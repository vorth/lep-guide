// The parts of iNaturalist's API (https://api.inaturalist.org/v1/docs/) that the guide uses:
//  which taxa have been observed near a place at a time of year, taxon search by name, and the
//  taxonomy, a branch at a time.
//  Adapted from lepido's inaturalist.js.

const API = 'https://api.inaturalist.org/v1';
const TIMEOUT_MS = 15000;
// The most the API returns in one page
const MAX_RESULTS = 500;

export const taxonUrl = id => `https://www.inaturalist.org/taxa/${ id }`;

// The filters of a nearbyTaxa search, as API (and website) parameters
const nearbyParams = ( { taxonId, latitude, longitude, radiusKm, weeks } ) =>
{
  const params = {
    taxon_id: String( taxonId ),
    lat: latitude.toFixed( 4 ),
    lng: longitude.toFixed( 4 ),
    radius: String( radiusKm ),
    verifiable: 'true',
  };
  if ( weeks ) params.week = weeks .join( ',' );
  return params;
}

/** The iNaturalist page of the observations of taxonId that a nearbyTaxa search counted */
export const observationsUrl = ( search, taxonId ) =>
  `https://www.inaturalist.org/observations?${ new URLSearchParams( nearbyParams( { ...search, taxonId } ) ) }`;

/**
 * A map tile URL template ({z}/{x}/{y}) for iNaturalist's 256-pixel tiles of dots, in `color`, at the
 * observations of taxonId that a nearbyTaxa search counted
 */
export const observationTilesUrl = ( search, taxonId, color ) =>
  `${ API }/points/{z}/{x}/{y}.png?${ new URLSearchParams( { ...nearbyParams( { ...search, taxonId } ), color } ) }`;

const get = async ( path, params ) =>
{
  const response = await fetch( `${ API }${ path }?${ new URLSearchParams( params ) }`,
    { signal: AbortSignal.timeout( TIMEOUT_MS ) } );
  if ( ! response.ok ) throw new Error( `iNaturalist returned HTTP ${ response.status }` );
  return response.json();
}

const brief = t => ( {
  id: t.id,
  name: t.name,
  rank: t.rank,
  commonName: t.preferred_common_name ?? null,
  photoUrl: t.default_photo ?.medium_url ?? null,
} );

// Answers for this session, keyed by query.  Failures aren't kept.
const nearbyCache = new Map();

/**
 * Taxa observed within radiusKm of a spot, in the given weeks of the year (1-53, in any year;
 * null for the whole year), most observed first:
 * { total, taxa: [ { id, name, rank, commonName, count, photoUrl } ] }
 */
export const nearbyTaxa = search =>
{
  const params = { ...nearbyParams( search ), per_page: String( MAX_RESULTS ) };
  const key = JSON.stringify( params );
  let result = nearbyCache.get( key );
  if ( ! result ) {
    result = get( '/observations/species_counts', params ) .then( data => ( {
      total: data.total_results,
      taxa: data.results .map( ( { count, taxon } ) => ( {
        ...brief( taxon ),
        count,
      } ) ),
    } ) );
    nearbyCache.set( key, result );
    result .catch( () => nearbyCache.delete( key ) );
  }
  return result;
}

// Observed-day counts for this session, keyed by query.  Failures aren't kept.
const daysCache = new Map();
// Before any observation; the histogram starts at the first one
const EARLIEST = '1800-01-01';

/**
 * How many observations of taxonId there are near a nearbyTaxa search's spot on each day of the
 * year, in any year: a Map from 'month-day' (as in '7-4') to count, without the days with none
 */
export const observedDays = ( search, taxonId ) =>
{
  const { week, ...near } = nearbyParams( { ...search, taxonId } );
  const params = { ...near, date_field: 'observed', interval: 'day', d1: EARLIEST, d2: new Date() .toISOString() .slice( 0, 10 ) };
  const key = JSON.stringify( near );
  let result = daysCache.get( key );
  if ( ! result ) {
    result = get( '/observations/histogram', params ) .then( data => {
      const counts = new Map();
      for ( const [ date, count ] of Object.entries( data.results.day ) ) {
        if ( ! count ) continue;
        const [ , month, day ] = date .split( '-' ) .map( Number );
        const md = `${ month }-${ day }`;
        counts .set( md, ( counts .get( md ) ?? 0 ) + count );
      }
      return counts;
    } );
    daysCache.set( key, result );
    result .catch( () => daysCache.delete( key ) );
  }
  return result;
}

/** Taxa whose names start with `text`, best matches first: [ { id, name, rank, commonName, photoUrl } ] */
export const searchTaxa = async text =>
{
  const data = await get( '/taxa/autocomplete', { q: text, is_active: 'true', per_page: '10' } );
  return data.results .map( brief );
}

const getTaxon = async id =>
{
  const data = await get( `/taxa/${ id }`, {} );
  if ( ! data.results ?.length ) throw new Error( `No taxon ${ id }` );
  return data.results[ 0 ];
}

/** One taxon by id: { id, name, rank, commonName, photoUrl } */
export const fetchTaxon = async id => brief( await getTaxon( id ) );

// The top of iNaturalist's tree
export const LIFE_ID = 48460;
// The most taxa the API looks up at once
const MAX_IDS = 30;

const node = t => ( { ...brief( t ), parentId: t.parent_id ?? null } );
const byName = ( a, b ) => a.name .localeCompare( b.name );

// Taxa with their children, for this session, keyed by id.  Failures aren't kept.
const branchCache = new Map();

/**
 * Taxa with their active children, for browsing the tree, in the order of `ids`:
 *  [ { id, name, rank, commonName, photoUrl, parentId, ancestorIds, children: [ { ...without
 *  ancestorIds and children } ] } ].  ancestorIds runs from Life down to the taxon's parent.
 */
export const fetchBranches = ids =>
{
  const missing = [ ...new Set( ids ) ] .filter( id => ! branchCache .has( id ) );
  for ( let i = 0; i < missing.length; i += MAX_IDS ) {
    const batch = missing .slice( i, i + MAX_IDS );
    const found = get( `/taxa/${ batch .join( ',' ) }`, {} ) .then( data => new Map( data.results .map( t => [ t.id, {
      ...node( t ),
      ancestorIds: ( t.ancestor_ids ?? [] ) .filter( a => a !== t.id ),
      children: ( t.children ?? [] ) .filter( c => c.is_active !== false ) .map( node ) .sort( byName ),
    } ] ) ) );
    for ( const id of batch ) {
      const branch = found .then( m => m .get( id ) ?? Promise .reject( new Error( `No taxon ${ id }` ) ) );
      branchCache .set( id, branch );
      branch .catch( () => branchCache .delete( id ) );
    }
  }
  return Promise.all( ids .map( id => branchCache .get( id ) ) );
}

// ISO 8601 week number (1-53) of a calendar date
export const isoWeek = ( year, month, day ) =>
{
  const d = new Date( Date.UTC( year, month - 1, day ) );
  // The Thursday of this week decides which year the week belongs to
  d .setUTCDate( d .getUTCDate() + 3 - ( ( d .getUTCDay() + 6 ) % 7 ) );
  const jan1 = Date.UTC( d .getUTCFullYear(), 0, 1 );
  return Math.floor( ( d .getTime() - jan1 ) / 86400000 / 7 ) + 1;
}

/**
 * The weeks of the year from `before` weeks before `week` to `after` weeks after it, wrapping
 * around the new year; null if that covers the whole year.
 */
export const weeksAround = ( week, before, after ) =>
{
  if ( before + after + 1 >= 52 ) return null;
  const weeks = new Set();
  for ( let k = -before; k <= after; k++ ) weeks .add( ( ( ( week - 1 + k ) % 52 ) + 52 ) % 52 + 1 );
  // Week 53 exists only in some years; include it whenever the window reaches the turn of the year
  if ( weeks .has( 52 ) || weeks .has( 1 ) || week === 53 ) weeks .add( 53 );
  return [ ...weeks ] .sort( ( a, b ) => a - b );
}
