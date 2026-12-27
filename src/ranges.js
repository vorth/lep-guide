import { createSignal } from 'solid-js';
import {
  cellToParent, getHexagonAreaAvg, getResolution, latLngToCell, polygonToCells, UNITS,
} from 'h3-js';

// Subspecies ranges from Butterflies of America (via the dev server's /boa/ranges), fetched
//  when a panel for a species with more than one subspecies is opened, and the test of which
//  of them reach the search circle.  A range is H3 cells, compacted: cells of resolutions up
//  to 4, so a place is in it if its cell or any cell containing it is.

const RANGE_RES = 4;
// The circle is covered at the finest resolution that takes at most this many cells
const MAX_CIRCLE_CELLS = 500;
// Beyond this the circle is too much of the globe to say anything useful
const MAX_KM = 2000;
const CIRCLE_POINTS = 32;
const EARTH_KM = 6371;

// Map page → { cells: Set, covers: Set } for each subspecies; null while loading or if it failed
const [ loaded, setLoaded ] = createSignal( {} );
const started = new Set();

const prepare = cells =>
{
  const set = new Set( cells );
  // Every cell that contains a range cell, so a coarse circle cell can be matched too
  const covers = new Set( cells );
  for ( const c of cells ) for ( let r = getResolution( c ) - 1; r >= 0; r-- ) covers .add( cellToParent( c, r ) );
  return { cells: set, covers };
}

/** Fetch a species' subspecies ranges, once */
export const loadRanges = species =>
{
  const { map } = species;
  if ( ! map || species.subspecies.length < 2 || started .has( map ) ) return;
  started .add( map );
  fetch( `/boa/ranges?map=${ encodeURIComponent( map ) }` )
    .then( r => r.ok ? r.json() : r.json() .then( b => Promise.reject( new Error( b.error ?? `HTTP ${ r.status }` ) ) ) )
    .then( ( { subspecies } ) => {
      const prepared = Object.fromEntries( Object.entries( subspecies ) .map( ( [ name, cells ] ) => [ name, prepare( cells ) ] ) );
      setLoaded( all => ( { ...all, [ map ]: prepared } ) );
    } )
    .catch( e => {
      console.warn( `Ranges for ${ species.name } not loaded:`, e.message );
      started .delete( map );
    } );
}

// The circle's points, [ lat, lng ], at its edge
const circle = ( { lat, lng }, km ) =>
{
  const d = km / EARTH_KM;
  const lat1 = lat * Math.PI / 180;
  const lng1 = lng * Math.PI / 180;
  return Array.from( { length: CIRCLE_POINTS }, ( _, k ) => {
    const bearing = 2 * Math.PI * k / CIRCLE_POINTS;
    const lat2 = Math.asin( Math.sin( lat1 ) * Math.cos( d ) + Math.cos( lat1 ) * Math.sin( d ) * Math.cos( bearing ) );
    const lng2 = lng1 + Math.atan2( Math.sin( bearing ) * Math.sin( d ) * Math.cos( lat1 ), Math.cos( d ) - Math.sin( lat1 ) * Math.sin( lat2 ) );
    return [ lat2 * 180 / Math.PI, lng2 * 180 / Math.PI ];
  } );
}

// The cells covering the circle: those inside it, and those under its centre and edge (which
//  catch a circle smaller than a cell)
const circleCells = ( place, km ) =>
{
  const area = Math.PI * km * km;
  let res = RANGE_RES;
  while ( res > 0 && area / getHexagonAreaAvg( res, UNITS.km2 ) > MAX_CIRCLE_CELLS ) res--;
  const edge = circle( place, km );
  return new Set( [
    ...polygonToCells( edge, res ),
    latLngToCell( place.lat, place.lng, res ),
    ...edge .map( ( [ lat, lng ] ) => latLngToCell( lat, lng, res ) ),
  ] );
}

const reaches = ( { cells, covers }, circle ) =>
{
  for ( const c of circle ) {
    if ( covers .has( c ) ) return true;
    for ( let r = getResolution( c ) - 1; r >= 0; r-- ) if ( cells .has( cellToParent( c, r ) ) ) return true;
  }
  return false;
}

/**
 * A species' subspecies, split by whether their ranges reach the circle: { here, elsewhere },
 *  each [ BOA subspecies ].  Null if that's not known (ranges not loaded, or the circle too big).
 *  A subspecies without a range counts as here, since it can't be ruled out.
 */
export const subspeciesHere = ( species, place, km ) =>
{
  const ranges = loaded()[ species.map ];
  if ( ! ranges || km > MAX_KM ) return null;
  const cells = circleCells( place, km );
  const here = [], elsewhere = [];
  for ( const s of species.subspecies ) ( ! ranges[ s.name ] || reaches( ranges[ s.name ], cells ) ? here : elsewhere ) .push( s );
  return { here, elsewhere };
}
