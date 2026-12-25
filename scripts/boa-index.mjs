// Makes src/boa-index.json from Butterflies of America's US & Canada images page: for each
//  species, its iNaturalist taxon id, name, thumbnails and range map pages, and the
//  thumbnails pages of its subspecies.  The page can't be fetched by the app itself (no CORS).
//
//   pnpm boa-index [saved-page.htm]

import { readFile, writeFile } from 'node:fs/promises';

const SITE = 'https://www.butterfliesofamerica.com';
const PAGE = `${ SITE }/US-Can-images.htm`;
const OUT = new URL( '../src/boa-index.json', import.meta.url );
// The site refuses requests that don't look like a browser's
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

const load = async path =>
{
  if ( path ) return readFile( path, 'utf8' );
  const response = await fetch( PAGE, { headers: { 'User-Agent': USER_AGENT } } );
  if ( ! response.ok ) throw new Error( `${ PAGE }: HTTP ${ response.status }` );
  return response.text();
}

const decode = text => text
  .replace( /&#(\d+);/g, ( _, n ) => String.fromCodePoint( Number( n ) ) )
  .replace( /&quot;/g, '"' ) .replace( /&lt;/g, '<' ) .replace( /&gt;/g, '>' ) .replace( /&amp;/g, '&' )
  .trim();

// Links with a given title: [ { index, href, text } ]
const links = ( html, title ) =>
{
  const pattern = new RegExp( `<a\\s[^>]*?href=("?)([^\\s">]+)\\1[^>]*?title="${ title }"[^>]*>([^<]+)</a>`, 'g' );
  return [ ...html .matchAll( pattern ) ] .map( m => ( { index: m.index, href: m[ 2 ], text: decode( m[ 3 ] ) } ) );
}

const html = await load( process.argv[ 2 ] );
const species = links( html, 'species thumbnails' );
const index = species .map( ( s, k ) => {
  // From this species' link to the next one's
  const chunk = html .slice( s.index, species[ k + 1 ] ?.index ?? html.length );
  // The species' own paragraph, which has its map and iNaturalist links
  const own = chunk .slice( 0, chunk .indexOf( '</p>' ) );
  const map = own .match( /<a\s[^>]*?id=ma\s[^>]*?href=("?)([^\s">]+)\1/ ) ?.[ 2 ] ?? null;
  const inat = own .match( /<a\s[^>]*?id=w\s[^>]*?href=[^>]*?taxon_id=(\d+)/ ) ?.[ 1 ];
  return {
    inat: inat ? Number( inat ) : null,
    name: s.text,
    thumbs: s.href,
    map,
    subspecies: links( chunk, 'subspecies thumbnails' )
      .map( ss => ( { name: ss.text .split( /\s+/ ) .at( -1 ), page: ss.href } ) ),
  };
} );

await writeFile( OUT, JSON.stringify( { site: SITE, species: index } ) + '\n' );
const withSubspecies = index .filter( s => s.subspecies.length ) .length;
console.log( `${ index.length } species (${ withSubspecies } with subspecies, ${ index .filter( s => ! s.inat ) .length } without an iNaturalist id) written to src/boa-index.json` );
