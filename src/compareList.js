import { createSignal } from 'solid-js';
import { asColumn, columnsFor, loadTaxonomy } from './boa.js';

// The compare screen's columns, in order: [ { rank, name, commonName, thumbs } ], one per
//  species without subspecies or subspecies, each at most once.  Kept in localStorage, and shared
//  by every window of the app: a change in one shows in the others.

const STORAGE_KEY = 'lep-guide.compare-list';
// The drag data type for a result's iNaturalist taxon
export const TAXON_TYPE = 'application/x-lep-guide-taxon';
export const COMPARE_PATH = '/compare';
const COMPARE_WINDOW = 'lep-guide-compare';

const load = () =>
{
  try {
    const columns = JSON.parse( localStorage .getItem( STORAGE_KEY ) );
    if ( Array.isArray( columns ) ) return columns;
  } catch {}
  return [];
}

export const [ columns, setColumns ] = createSignal( load() );

// Another window changed the list
addEventListener( 'storage', e => { if ( e.key === STORAGE_KEY ) setColumns( load() ); } );

const save = list =>
{
  setColumns( list );
  try {
    localStorage .setItem( STORAGE_KEY, JSON.stringify( list ) );
  } catch ( e ) {
    console.warn( 'Compare list not saved:', e );
  }
}

/** Whether a column for the named taxon is there */
export const hasColumn = name => columns() .some( c => c.name === name );

/** Add columns for taxa (BoA nodes), skipping those already there; returns those added */
export const addColumns = nodes =>
{
  const list = load();
  const added = nodes .filter( n => ! list .some( c => c.name === n.name ) ) .map( asColumn );
  if ( added.length ) save( [ ...list, ...added ] );
  return added;
}

export const removeColumn = name => save( load() .filter( c => c.name !== name ) );

/** Move the named column to where another one is */
export const moveColumn = ( name, toName ) =>
{
  const list = load();
  const from = list .findIndex( c => c.name === name );
  const to = list .findIndex( c => c.name === toName );
  if ( from < 0 || to < 0 || from === to ) return;
  const [ moved ] = list .splice( from, 1 );
  list .splice( to, 0, moved );
  save( list );
}

/**
 * Add an iNaturalist taxon ({ id, name, rank }) to the comparison, matched to BoA by its
 *  iNaturalist id, else its name.  Resolves with a message saying what happened.
 */
export const compareInatTaxon = async taxon =>
{
  let byInat, byName;
  try {
    ( { byInat, byName } = await loadTaxonomy() );
  } catch ( e ) {
    return `Couldn't load the Butterflies of America taxonomy: ${ e.message }`;
  }
  const node = byInat .get( taxon.id ) ?? byName .get( taxon.name );
  if ( ! node ) return `${ taxon.name } isn't a species or subspecies in Butterflies of America's US & Canada list.`;
  const added = addColumns( columnsFor( node ) );
  return added.length ? `Added ${ added .map( c => c.name ) .join( ', ' ) } to the comparison.`
    : `${ node.name } is already in the comparison.`;
}

/** Show the compare screen in its own window, reusing it (without reloading) if it's open */
export const openCompareWindow = () =>
{
  const w = open( '', COMPARE_WINDOW );
  if ( ! w ) return;
  if ( w.location.pathname !== COMPARE_PATH ) w.location = COMPARE_PATH;
  w .focus();
}
