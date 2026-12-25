import { createSignal } from 'solid-js';

// The comparison panel's state: up to three detail panels, one for each species dropped on it
//  (the same species can be dropped again, to compare its subspecies), each matched to its page
//  in Butterflies of America (BOA).  A panel shows its species' range map until a subspecies
//  is chosen, then that subspecies' thumbnails; for a species without subspecies, the choice
//  is between the range map and the species' thumbnails.  Kept in localStorage.

const STORAGE_KEY = 'lep-guide.compare';
export const MAX_PANELS = 3;
// The drag data type for a result's taxon, so a drop needn't look it up again
export const TAXON_TYPE = 'application/x-lep-guide-taxon';
const BOA_SITE = 'https://www.butterfliesofamerica.com';
// A panel's choice of the species' own thumbnails, for species without subspecies (no
//  subspecies name has a colon)
export const SPECIES_THUMBNAILS = ':thumbnails';

const load = () =>
{
  try {
    const { panels } = JSON.parse( localStorage .getItem( STORAGE_KEY ) ) ?? {};
    if ( Array.isArray( panels ) ) return panels .slice( 0, MAX_PANELS );
  } catch {}
  return [];
}

/**
 * [ { key, taxon: { id, name, commonName, photoUrl }, species: BOA species,
 *     subspecies: name, SPECIES_THUMBNAILS or '' } ]
 */
export const [ panels, setPanels ] = createSignal( load() );

export const savePanels = panels =>
{
  try {
    localStorage .setItem( STORAGE_KEY, JSON.stringify( { panels } ) );
  } catch ( e ) {
    console.warn( 'Comparison not saved:', e );
  }
}

// The BOA index (made by scripts/boa-index.mjs), loaded when first needed
let boa = null;
const loadBoa = () => boa ??= import( './boa-index.json' ) .then( ( { default: index } ) => ( {
  byInat: new Map( index.species .filter( s => s.inat ) .map( s => [ s.inat, s ] ) ),
  byName: new Map( index.species .map( s => [ s.name, s ] ) ),
} ) );

/** Add a panel for a taxon; resolves with why not, if it can't be compared */
export const addPanel = async taxon =>
{
  const { byInat, byName } = await loadBoa();
  const species = byInat .get( taxon.id ) ?? ( taxon.rank === 'species' ? byName .get( taxon.name ) : undefined );
  if ( ! species ) return `${ taxon.name } isn't a species in Butterflies of America's US & Canada list.`;
  const { id, name, commonName, photoUrl } = taxon;
  setPanels( ps => ps.length >= MAX_PANELS ? ps : [ ...ps, {
    key: Math .max( 0, ...ps .map( p => p.key ) ) + 1,
    taxon: { id, name, commonName, photoUrl },
    species,
    subspecies: '',
  } ] );
  return null;
}

export const removePanel = key => setPanels( ps => ps .filter( p => p.key !== key ) );

export const chooseSubspecies = ( key, subspecies ) =>
  setPanels( ps => ps .map( p => p.key === key ? { ...p, subspecies } : p ) );

/** What a panel shows: { label, url } */
export const panelDetail = panel =>
{
  const { species, subspecies } = panel;
  if ( subspecies === SPECIES_THUMBNAILS ) return { label: 'thumbnails', url: BOA_SITE + species.thumbs };
  const chosen = species.subspecies .find( s => s.name === subspecies );
  if ( ! chosen ) return { label: 'range map', url: `${ BOA_SITE }${ species.map }?a` };
  return { label: `ssp. ${ chosen.name }`, url: BOA_SITE + chosen.page };
}
