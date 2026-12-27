// A Vite plugin that gives the app what it needs from Butterflies of America (BoA), whose
//  pages can't be fetched by the app itself (no CORS, and it refuses requests that don't look
//  like a browser's).  All routes answer JSON:
//
//   /boa/taxonomy.json                BoA's taxonomy, from its US & Canada images page: a tree of
//                                     { rank, name, commonName, thumbs, inat, map, children }.
//                                     Kept in .cache/ and refreshed daily.
//   /boa/specimens?thumbs=<page>      a taxon's mounted specimen photos, type specimens last:
//                                     { commonName, specimens: [ { kind, label, dorsal, ventral, page } ] }
//   /boa/ranges?map=<map page>        each subspecies' range, as H3 cells (compacted, resolutions
//                                     up to 4): { subspecies: { name: [ cell ] } }
//
//  See docs/compare-spec.md for how the pages are read.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const SITE = 'https://www.butterfliesofamerica.com';
const PAGE = '/US-Can-images.htm';
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const TAXONOMY_MAX_AGE_MS = 24 * 60 * 60 * 1000;
// Only BoA's own pages of each kind, so the routes can't be used to fetch anything else
const MAP_PAGE = /^\/L\/m\/[\w.%-]+_map\d*\.htm$/;
const THUMBS_PAGE = /^\/L\/tu?\/[\w.%-]+\.htm$/;

// The paragraph ids that mark each rank on the US & Canada page
const RANKS = {
  p1ssf: 'superfamily', p1f: 'family', p1sf: 'subfamily', p1t: 'tribe', p1st: 'subtribe',
  p1g: 'genus', p1sg: 'subgenus', p9: 'species', p9s: 'subspecies',
};
const RANK_ORDER = Object.values( RANKS );

const get = async ( path, as = 'text' ) =>
{
  const url = new URL( path, SITE );
  const response = await fetch( url, { headers: { 'User-Agent': USER_AGENT } } );
  if ( ! response.ok ) throw new Error( `${ url }: HTTP ${ response.status }` );
  return response[ as ]();
}

const decode = text => text
  .replace( /&#(\d+);/g, ( _, n ) => String.fromCodePoint( Number( n ) ) )
  .replace( /&nbsp;/g, ' ' )
  .replace( /&quot;/g, '"' ) .replace( /&lt;/g, '<' ) .replace( /&gt;/g, '>' ) .replace( /&amp;/g, '&' );

// An HTML fragment's text
const text = html => decode( html .replace( /<!--[\s\S]*?-->/g, '' ) .replace( /<[^>]+>/g, '' ) )
  .replace( /\s+/g, ' ' ) .trim();

// A link's target, as a path on BoA's site, relative to the page it's on
const sitePath = ( href, page ) => new URL( decode( href ), new URL( page, SITE ) ) .pathname;

// Taxonomy

const parseTaxonomy = html =>
{
  const root = { rank: 'root', name: '', children: [] };
  // The latest taxon of each rank, so each new one goes under the nearest higher rank above it
  const open = [ root ];
  for ( const [ , id, body ] of html .matchAll( /<p id=(\w+)>([\s\S]*?)<\/p>/g ) ) {
    const rank = RANKS[ id ];
    if ( ! rank ) continue;
    const link = body .match( new RegExp( `<a\\s[^>]*?href=("?)([^\\s">]+)\\1[^>]*?title="${ rank } thumbnails"[^>]*>([^<]+)</a>` ) );
    if ( ! link ) continue;
    // A family's or superfamily's name isn't its link's text ("pix")
    const name = text( body .match( /<b class=fnm[^>]*>([^<]+)<\/b>/ ) ?.[ 1 ] ?? link[ 3 ] );
    const node = { rank, name, thumbs: link[ 2 ] };
    const commonName = body .match( /<i id=e>([^<]+)<\/i>/ ) ?.[ 1 ];
    if ( commonName ) node.commonName = text( commonName );
    const inat = body .match( /<a\s[^>]*?id=w\s[^>]*?href=[^>]*?taxon_id=(\d+)/ ) ?.[ 1 ];
    if ( inat ) node.inat = Number( inat );
    const map = body .match( /<a\s[^>]*?id=ma\s[^>]*?href=("?)([^\s">]+)\1/ ) ?.[ 2 ];
    if ( map ) node.map = map;
    const level = RANK_ORDER .indexOf( rank );
    while ( open.length > 1 && RANK_ORDER .indexOf( open.at( -1 ).rank ) >= level ) open .pop();
    ( open.at( -1 ).children ??= [] ) .push( node );
    open .push( node );
  }
  return root;
}

// Specimens

// A specimens page's photos, in order: [ { src, label } ].  Each is in a table of its own, with
//  its label in the bold text of the row below.
const pagePhotos = ( html, page ) => html .split( /<table\b/i ) .slice( 1 ) .flatMap( table => {
  const src = table .match( /<img\s[^>]*?src=("?)([^\s">]+)\1/i ) ?.[ 2 ];
  if ( ! src || ! /images\//i .test( src ) ) return [];
  const below = table .split( /<tr\b/i ) .slice( 2 ) .join( '' ) .replace( /<!--[\s\S]*?-->/g, '' );
  const label = below .match( /<b>([\s\S]*?)<\/b>/i ) ?.[ 1 ];
  return label === undefined ? [] : [ { src: SITE + sitePath( src, page ), label: text( label ) } ];
} );

const specimen = ( kind, page, [ dorsal, ventral ] ) =>
  ( { kind, label: dorsal.label, dorsal: dorsal.src, ventral: ventral ?.src ?? null, page: SITE + page } );

// Pinned specimens are pairs, dorsal then ventral, paired by position (labels within a pair
//  occasionally differ by a typo)
const pinnedSpecimens = ( photos, page ) =>
{
  if ( photos.length % 2 ) console.warn( `BoA pinned specimens: ${ photos.length } photos, an odd number, on ${ page }` );
  const specimens = [];
  for ( let k = 0; k < photos.length; k += 2 ) specimens .push( specimen( 'pinned', page, photos .slice( k, k + 2 ) ) );
  return specimens;
}

// Type specimens come in pairs or threes (the third a photo of the specimen's labels), mixed on a
//  page.  Consecutive photos with the same label are one or more specimens: threes if they can be
const typeSpecimens = ( photos, page ) =>
{
  const runs = [];
  const key = label => label .replace( /[^\p{L}\p{N}]/gu, '' );
  for ( const p of photos ) {
    if ( runs.length && key( runs.at( -1 )[ 0 ].label ) === key( p.label ) ) runs.at( -1 ) .push( p );
    else runs .push( [ p ] );
  }
  return runs .flatMap( run => {
    const size = run.length % 3 === 0 ? 3 : 2;
    const specimens = [];
    for ( let k = 0; k < run.length; k += size ) specimens .push( specimen( 'type', page, run .slice( k, k + size ) ) );
    return specimens;
  } );
}

// Links on a taxon's main page to its photo pages of a kind, in order, without repeats
const collectionLinks = ( html, page, kind ) =>
{
  const pattern = new RegExp( `<a\\s[^>]*?href=("?)([^\\s">]+)\\1[^>]*>((?:(?!</a>)[\\s\\S])*?${ kind } Specimens(?:(?!</a>)[\\s\\S])*?)</a>`, 'g' );
  return [ ...new Set( [ ...html .matchAll( pattern ) ] .map( m => sitePath( m[ 2 ], page ) ) ) ];
}

const specimens = async thumbs =>
{
  const thumbsHtml = await get( thumbs );
  const mains = [ ...new Set( [ ...thumbsHtml .matchAll( /<a\s[^>]*?title="taxon page"[^>]*?href=("?)([^\s">]+)\1/g ) ]
    .map( m => sitePath( m[ 2 ], thumbs ) ) ) ];
  if ( ! mains.length ) throw new Error( `${ thumbs }: no taxon page link` );
  let commonName = null;
  const types = [], pinned = [];
  for ( const main of mains ) {
    const html = await get( main );
    commonName ??= html .match( /<font size="5"[^>]*>[\s\S]*?<br>\s*\(([^<]*)\)\s*<\/font>/ ) ?.[ 1 ] ?? null;
    for ( const page of collectionLinks( html, main, 'Pinned' ) ) pinned .push( ...pinnedSpecimens( pagePhotos( await get( page ), page ), page ) );
    for ( const page of collectionLinks( html, main, 'Type' ) ) types .push( ...typeSpecimens( pagePhotos( await get( page ), page ), page ) );
  }
  return { commonName: commonName && text( commonName ), specimens: [ ...pinned, ...types ] };
}

// Ranges

// A map page names its BoA taxon id, and has the specimen points, each naming its subspecies
//  and that subspecies' id: [ "philenor =astinous", 40.7428, -74.0355, "", 51 ]
const parseMapPage = html =>
{
  const id = html .match( /\bpageBoaTaxonID\s*=\s*(\d+)/ ) ?.[ 1 ];
  if ( ! id ) throw new Error( 'no BoA taxon id in the map page' );
  const names = new Map();
  const points = html .match( /\bconst points\s*=\s*\[([\s\S]*?)\];/ ) ?.[ 1 ] ?? '';
  for ( const [ , name, ssp ] of points .matchAll( /\[\s*"([^"]*)"\s*,[^\]]*?,\s*(\d+)\s*\]/g ) ) {
    if ( ! names .has( ssp ) ) names .set( ssp, name .split( /\s+/ )[ 0 ] );
  }
  return { id, names };
}

const ranges = async map =>
{
  const { id, names } = parseMapPage( await get( map ) );
  const data = await get( `/L/m/r/${ id }.json`, 'json' );
  const subspecies = {};
  for ( const [ key, cells ] of Object.entries( data ) ) {
    if ( key === id || key .startsWith( '_' ) || ! Array.isArray( cells ) ) continue;
    const name = names .get( key );
    if ( name ) subspecies[ name ] = cells;
    else console.warn( `${ map }: no name for BoA taxon ${ key }` );
  }
  return { subspecies };
}

// Routes

const send = ( res, status, body ) =>
{
  res.statusCode = status;
  res .setHeader( 'Content-Type', 'application/json' );
  res .end( JSON.stringify( body ) );
}

// A route answering with fetch( key ), for the key a request's query parameter gives; each
//  answer kept while the server runs, failures not
const cachedRoute = ( param, valid, fetch ) =>
{
  const answers = new Map();
  return async ( req, res ) => {
    const key = new URL( req.url, 'http://localhost' ) .searchParams .get( param );
    if ( ! key || ! valid .test( key ) ) return send( res, 400, { error: `${ param } must be a BoA page of the right kind` } );
    if ( ! answers .has( key ) ) answers .set( key, fetch( key ) );
    try {
      send( res, 200, await answers .get( key ) );
    } catch ( e ) {
      answers .delete( key );
      console.warn( `BoA ${ key }:`, e.message );
      send( res, 502, { error: e.message } );
    }
  };
}

export const boa = () => ( {
  name: 'boa',
  configureServer( server ) {
    const taxonomyFile = join( server.config.root, '.cache', 'boa-taxonomy.json' );
    let taxonomy = null;

    // The cached taxonomy if it's recent enough, else a fresh one
    const loadTaxonomy = async () =>
    {
      try {
        const cached = JSON.parse( await readFile( taxonomyFile, 'utf8' ) );
        if ( Date.now() - cached.fetched < TAXONOMY_MAX_AGE_MS ) return cached;
      } catch {}
      const fresh = { fetched: Date.now(), site: SITE, root: parseTaxonomy( await get( PAGE ) ) };
      await mkdir( dirname( taxonomyFile ), { recursive: true } );
      await writeFile( taxonomyFile, JSON.stringify( fresh ) + '\n' );
      console.log( `BoA taxonomy read from ${ SITE }${ PAGE }` );
      return fresh;
    }

    // For the app to tell that BoA is reachable through this server (a static deployment has no /boa)
    server.middlewares .use( '/boa/status', ( req, res ) => send( res, 200, { ok: true } ) );
    server.middlewares .use( '/boa/taxonomy.json', async ( req, res ) => {
      const now = Date.now();
      if ( taxonomy && now - taxonomy.started > TAXONOMY_MAX_AGE_MS ) taxonomy = null;
      taxonomy ??= { started: now, loading: loadTaxonomy() };
      try {
        send( res, 200, await taxonomy.loading );
      } catch ( e ) {
        taxonomy = null;
        console.warn( 'BoA taxonomy:', e.message );
        send( res, 502, { error: e.message } );
      }
    } );
    server.middlewares .use( '/boa/specimens', cachedRoute( 'thumbs', THUMBS_PAGE, specimens ) );
    server.middlewares .use( '/boa/ranges', cachedRoute( 'map', MAP_PAGE, ranges ) );
  },
} );
