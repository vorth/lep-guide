import { createMemo, createSignal, For, Match, onSettled, Show, Switch, untrack } from 'solid-js';

import { fetchBranches, LIFE_ID } from './inaturalist.js';

// The explorer's taxon browser: iNaturalist's taxonomy as a tree, like the compare screen's Add
//  taxon dialog, open along one branch only, down to the taxon last clicked and its subtaxa.  It
//  starts on props.start (an iNaturalist id) and fetches each taxon's children when first opened,
//  so it never loads more of the tree than has been looked at.  Select calls props.onChoose( taxon )
//  with the selected taxon; props.onClose() is called when it closes.

const ITALIC_RANKS = new Set( [
  'genus', 'genushybrid', 'subgenus', 'section', 'subsection', 'complex',
  'species', 'hybrid', 'subspecies', 'variety', 'form', 'infrahybrid',
] );

export const TaxonBrowser = props =>
{
  let dialogEl;
  let treeEl;
  // Every taxon seen, and the children of those fetched, by id
  const [ taxa, setTaxa ] = createSignal( new Map() );
  const [ children, setChildren ] = createSignal( new Map() );
  const [ selectedId, setSelectedId ] = createSignal( null );
  const [ error, setError ] = createSignal( null );

  const learn = branches =>
  {
    setTaxa( prev => {
      const next = new Map( prev );
      for ( const b of branches ) for ( const t of [ b, ...b.children ] ) if ( ! next .has( t.id ) ) next .set( t.id, t );
      return next;
    } );
    setChildren( prev => new Map( [ ...prev, ...branches .map( b => [ b.id, b.children ] ) ] ) );
  }

  const load = ids => fetchBranches( ids ) .then( learn, e => setError( e.message ) );

  // The starting taxon, then everything above it, with their children
  fetchBranches( [ untrack( () => props.start ) ] )
    .then( async ( [ start ] ) => {
      await load( [ ...start.ancestorIds, start.id ] );
      setSelectedId( start.id );
      requestAnimationFrame( () => treeEl ?.querySelector( '.taxon.selected' ) ?.scrollIntoView( { block: 'center' } ) );
    } )
    .catch( e => setError( e.message ) );

  // The selected taxon and those above it
  const branch = createMemo( () => {
    const ids = new Set();
    for ( let id = selectedId(); id; id = taxa() .get( id ) ?.parentId ) ids .add( id );
    return ids;
  } );

  const select = t =>
  {
    setSelectedId( t.id );
    if ( ! children() .has( t.id ) ) load( [ t.id ] );
  }

  const close = () => dialogEl .close();
  const choose = () =>
  {
    const t = taxa() .get( selectedId() );
    if ( ! t ) return;
    props.onChoose( t );
    close();
  }

  onSettled( () => dialogEl .showModal() );

  const Node = nodeProps => {
    const t = nodeProps.taxon;
    const kids = () => children() .get( t.id );
    const open = () => branch() .has( t.id );
    return (
      <li>
        <button type="button" class={ [ 'taxon', { selected: selectedId() === t.id, open: open() } ] }
          aria-expanded={ kids() ?.length === 0 ? undefined : open() }
          onClick={ () => select( t ) } onDblClick={ choose }>
          <span class="rank">{ t.rank }</span>
          <span class={ [ 'name', { italic: ITALIC_RANKS .has( t.rank ) } ] }>{ t.name }</span>
          <Show when={ t.commonName }><span class="common">{ t.commonName }</span></Show>
        </button>
        <Show when={ open() && kids() ?.length }>
          <ul><For each={ kids() }>{ child => <Node taxon={ child } /> }</For></ul>
        </Show>
        <Show when={ open() && ! kids() && ! error() }>
          <p class="status loading-children">Loading…</p>
        </Show>
      </li>
    );
  }

  return (
    <dialog ref={ dialogEl } class="taxon-dialog" aria-label="Choose a taxon" onClose={ () => props.onClose() }>
      <h2>Choose a taxon</h2>
      <div class="tree" ref={ treeEl }>
        <Switch>
          <Match when={ children() .has( LIFE_ID ) }>
            <ul><For each={ children() .get( LIFE_ID ) }>{ child => <Node taxon={ child } /> }</For></ul>
          </Match>
          <Match when={ ! error() }><p class="status">Loading the taxonomy…</p></Match>
        </Switch>
        <Show when={ error() }><p class="status error">Couldn't load from iNaturalist: { error() }</p></Show>
      </div>
      <footer>
        <button type="button" class="small" onClick={ close }>Cancel</button>
        <button type="button" class="small primary" disabled={ ! selectedId() } onClick={ choose }>Select</button>
      </footer>
    </dialog>
  );
}
