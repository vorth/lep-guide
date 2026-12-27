import { createSignal } from 'solid-js';

// What the app gets from Butterflies of America (BoA), by way of the dev server (boa-server.js):
//  the taxonomy, loaded when first needed, and each taxon's specimen photos.  Without that server
//  (deployed as static files, as on GitHub Pages) there's none of it, and the app leaves out
//  everything that needs it.

const json = async url =>
{
  const response = await fetch( url );
  if ( response.ok ) return response.json();
  const body = await response.json() .catch( () => ( {} ) );
  throw new Error( body.error ?? `HTTP ${ response.status }` );
}

/** Whether the dev server's BoA routes answer; false until known */
export const [ boaAvailable, setBoaAvailable ] = createSignal( false );
fetch( '/boa/status' )
  .then( r => r.ok ? r.json() : null )
  .then( status => setBoaAvailable( status ?.ok === true ), () => {} );

// The ranks a comparison column can be
export const comparable = node => node.rank === 'species' || node.rank === 'subspecies';

let taxonomy = null;

/**
 * BoA's taxonomy: { root, byInat, byName }.  Each node is { rank, name, commonName, thumbs, inat,
 *  map, children, parent }; byInat and byName find species and subspecies.
 */
export const loadTaxonomy = () => taxonomy ??= json( '/boa/taxonomy.json' )
  .then( ( { root } ) => {
    const byInat = new Map(), byName = new Map();
    const visit = ( node, parent ) => {
      node.parent = parent;
      if ( comparable( node ) ) {
        byName .set( node.name, node );
        if ( node.inat ) byInat .set( node.inat, node );
      }
      for ( const child of node.children ?? [] ) visit( child, node );
    }
    visit( root, null );
    return { root, byInat, byName };
  } )
  .catch( e => {
    // So it can be tried again
    taxonomy = null;
    throw e;
  } );

/** The columns choosing a taxon adds: a species' subspecies if it has any, else the taxon */
export const columnsFor = node => node.rank === 'species' && node.children ?.length ? node.children : [ node ];

/** What a column keeps of its taxon */
export const asColumn = ( { rank, name, commonName, thumbs } ) => ( { rank, name, commonName: commonName ?? null, thumbs } );

// Answers for this session, keyed by thumbnails page.  Failures aren't kept.
const specimensCache = new Map();

/** A taxon's specimens, type specimens first: { commonName, specimens: [ { kind, label, dorsal, ventral } ] } */
export const fetchSpecimens = thumbs =>
{
  if ( ! specimensCache .has( thumbs ) ) {
    specimensCache .set( thumbs, json( `/boa/specimens?thumbs=${ encodeURIComponent( thumbs ) }` )
      .catch( e => {
        specimensCache .delete( thumbs );
        throw e;
      } ) );
  }
  return specimensCache .get( thumbs );
}
