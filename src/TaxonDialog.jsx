import { createMemo, createSignal, For, Match, onSettled, Show, Switch } from 'solid-js';

import { columnsFor, comparable, loadTaxonomy } from './boa.js';
import { addColumns, hasColumn } from './compareList.js';

// The Add taxon dialog: BoA's taxonomy as a tree, open along one branch only, down to the taxon
//  last clicked and its subtaxa.  Select adds the selected species or subspecies (a species with
//  subspecies adds each of them) to the comparison.  It opens on the taxon last clicked, kept in
//  localStorage.  props.onClose() is called when it closes.

const ITALIC_RANKS = new Set( [ 'genus', 'subgenus', 'species', 'subspecies' ] );
// The last taxon selected, as the names from the top of the tree down to it
const STORAGE_KEY = 'lep-guide.taxon-dialog-selected';

const savedPath = () =>
{
  try {
    const path = JSON.parse( localStorage .getItem( STORAGE_KEY ) );
    if ( Array.isArray( path ) ) return path;
  } catch {}
  return [];
}

// The saved taxon, or as far down its path as the tree still goes
const restore = root =>
{
  let node = null;
  for ( const name of savedPath() ) {
    const child = ( node ?? root ).children ?.find( c => c.name === name );
    if ( ! child ) break;
    node = child;
  }
  return node;
}

const save = node =>
{
  const path = [];
  for ( let n = node; n ?.parent; n = n.parent ) path .unshift( n.name );
  try {
    localStorage .setItem( STORAGE_KEY, JSON.stringify( path ) );
  } catch {}
}

export const TaxonDialog = props =>
{
  let dialogEl;
  const [ root, setRoot ] = createSignal( null );
  const [ error, setError ] = createSignal( null );
  const [ selected, setSelected ] = createSignal( null );

  loadTaxonomy() .then(
    t => {
      setRoot( t.root );
      // Else the superfamily, open to show its families
      setSelected( restore( t.root ) ?? t.root.children ?.[ 0 ] ?? null );
    },
    e => setError( e.message ) );

  // The selected taxon and those above it
  const branch = createMemo( () => {
    const nodes = new Set();
    for ( let n = selected(); n; n = n.parent ) nodes .add( n );
    return nodes;
  } );
  const selectable = () => {
    const node = selected();
    return !! node && comparable( node ) && columnsFor( node ) .some( n => ! hasColumn( n.name ) );
  }

  const close = () => dialogEl .close();
  const select = () =>
  {
    if ( ! selectable() ) return;
    addColumns( columnsFor( selected() ) );
    close();
  }

  onSettled( () => dialogEl .showModal() );

  const Node = nodeProps => {
    const node = nodeProps.node;
    return (
      <li>
        <button type="button" class={ [ 'taxon', { selected: selected() === node, open: branch() .has( node ) } ] }
          aria-expanded={ node.children ? branch() .has( node ) : undefined }
          onClick={ () => { setSelected( node ); save( node ); } }>
          <span class="rank">{ node.rank }</span>
          <span class={ [ 'name', { italic: ITALIC_RANKS .has( node.rank ) } ] }>{ node.name }</span>
          <Show when={ node.commonName }><span class="common">{ node.commonName }</span></Show>
          <Show when={ comparable( node ) && columnsFor( node ) .every( n => hasColumn( n.name ) ) }>
            <span class="in-list" title="In the comparison">✓</span>
          </Show>
        </button>
        <Show when={ node.children && branch() .has( node ) }>
          <ul><For each={ node.children }>{ child => <Node node={ child } /> }</For></ul>
        </Show>
      </li>
    );
  }

  return (
    <dialog ref={ dialogEl } class="taxon-dialog" aria-label="Add taxon" onClose={ () => props.onClose() }>
      <h2>Add taxon</h2>
      <div class="tree">
        <Switch>
          <Match when={ error() }><p class="status error">Couldn't load the taxonomy: { error() }</p></Match>
          <Match when={ ! root() }><p class="status">Loading the taxonomy…</p></Match>
          <Match when={ root() }>
            <ul><For each={ root() .children }>{ child => <Node node={ child } /> }</For></ul>
          </Match>
        </Switch>
      </div>
      <footer>
        <button type="button" class="small" onClick={ close }>Cancel</button>
        <button type="button" class="small primary" disabled={ ! selectable() } onClick={ select }>Select</button>
      </footer>
    </dialog>
  );
}
