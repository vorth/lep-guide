import { createSignal, For, Match, onCleanup, Show, Switch, untrack } from 'solid-js';

import './App.css';
import { fetchSpecimens } from './boa.js';
import {
  columns, compareInatTaxon, moveColumn, removeColumn, TAXON_TYPE,
} from './compareList.js';
import { fetchTaxon } from './inaturalist.js';
import { TaxonDialog } from './TaxonDialog.jsx';

// The compare screen: a column of specimen photos for each taxon in the compare list, side by
//  side, all showing the dorsal or all the ventral side.  Clicking a photo opens its BoA page.  Columns are reordered by dragging their
//  headers; search results dragged from the explorer are added.  See docs/compare-spec.md.

const MESSAGE_MS = 4000;
// The drag data type for a column being moved
const COLUMN_TYPE = 'application/x-lep-guide-column';

// An iNaturalist taxon being dropped: a result's, or one looked up from an iNaturalist link
const droppedTaxon = async dt =>
{
  const data = dt .getData( TAXON_TYPE );
  if ( data ) return JSON.parse( data );
  const text = dt .getData( 'text/uri-list' ) || dt .getData( 'text/plain' );
  const id = text .match( /inaturalist\.org\/taxa\/(\d+)/ ) ?.[ 1 ];
  return id ? fetchTaxon( Number( id ) ) : null;
}

// A link to the page a specimen's photos are on, scrolled to its label (just below the dorsal
//  photo) by a text fragment of its last words.  Not the whole label: every label starts with the
//  taxon's name, and some have a non-breaking space the fragment wouldn't match.
const FRAGMENT_WORDS = 4;
const pageLink = s =>
{
  const end = s.label .split( ' ' ) .slice( -FRAGMENT_WORDS ) .join( ' ' );
  return `${ s.page }#:~:text=${ encodeURIComponent( end ) .replace( /-/g, '%2D' ) }`;
}

const Specimens = props => (
  <ol class="specimens">
    <For each={ props.specimens }>{ s => (
      <li class="specimen">
        <Show when={ props.side === 'dorsal' || s.ventral } fallback={ <div class="no-image">No ventral photo</div> }>
          <a href={ pageLink( s ) } target="_blank" rel="noopener" title={ s.label }>
            <img src={ props.side === 'dorsal' ? s.dorsal : s.ventral } alt={ `${ props.side }: ${ s.label }` } loading="lazy" />
          </a>
        </Show>
      </li>
    ) }</For>
  </ol>
);

// A taxon's name, with a subspecies' own name in bold
const ScientificName = props => (
  <i class="scientific">
    <Show when={ props.column.rank === 'subspecies' } fallback={ props.column.name }>
      { props.column.name .replace( /\s+\S+$/, '' ) } <b>{ props.column.name .split( ' ' ) .at( -1 ) }</b>
    </Show>
  </i>
);

const Column = props =>
{
  const column = () => props.column();
  const [ result, setResult ] = createSignal( { status: 'loading' } );
  const [ dropping, setDropping ] = createSignal( false );
  // A column's taxon doesn't change
  untrack( () => fetchSpecimens( column().thumbs ) ) .then(
    r => setResult( { status: 'done', ...r } ),
    e => setResult( { status: 'error', error: e.message } ) );
  const commonName = () => column().commonName ?? result().commonName;

  const dragStart = e =>
  {
    e.dataTransfer .setData( COLUMN_TYPE, column().name );
    e.dataTransfer.effectAllowed = 'move';
  }
  const dragOver = e =>
  {
    if ( ! e.dataTransfer.types .includes( COLUMN_TYPE ) ) return;
    e .preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDropping( true );
  }
  const dragLeave = e => { if ( ! e.currentTarget .contains( e.relatedTarget ) ) setDropping( false ); }
  const drop = e =>
  {
    setDropping( false );
    const name = e.dataTransfer .getData( COLUMN_TYPE );
    if ( ! name ) return;
    e .preventDefault();
    e .stopPropagation();
    moveColumn( name, column().name );
  }

  return (
    <section class={ [ 'column', { dropping: dropping() } ] }
      onDragOver={ dragOver } onDragLeave={ dragLeave } onDrop={ drop }>
      <header draggable="true" onDragStart={ dragStart } title="Drag to move this column">
        <span class="names">
          <ScientificName column={ column() } />
          <Show when={ commonName() }><span class="common">{ commonName() }</span></Show>
        </span>
        <button type="button" class="remove" title="Close" aria-label={ `Close ${ column().name }` }
          onClick={ () => removeColumn( column().name ) }>×</button>
      </header>
      <div class="column-body">
        <Switch>
          <Match when={ result().status === 'loading' }><p class="status">Loading…</p></Match>
          <Match when={ result().status === 'error' }><p class="status error">Couldn't load: { result().error }</p></Match>
          <Match when={ result().specimens ?.length === 0 }><p class="status">No specimen photos in Butterflies of America.</p></Match>
          <Match when={ result().specimens }><Specimens specimens={ result().specimens } side={ props.side } /></Match>
        </Switch>
      </div>
    </section>
  );
}

export const CompareApp = () =>
{
  const [ side, setSide ] = createSignal( 'dorsal' );
  const [ adding, setAdding ] = createSignal( false );
  const [ dropping, setDropping ] = createSignal( false );
  const [ message, setMessage ] = createSignal( null );
  let messageTimer;
  document.title = 'Lep Guide: compare';

  const say = text =>
  {
    setMessage( text );
    clearTimeout( messageTimer );
    messageTimer = setTimeout( () => setMessage( null ), MESSAGE_MS );
  }
  onCleanup( () => clearTimeout( messageTimer ) );

  // Taxa from the explorer
  const taxonDrag = e => ! e.dataTransfer.types .includes( COLUMN_TYPE )
    && [ TAXON_TYPE, 'text/uri-list', 'text/plain' ] .some( t => e.dataTransfer.types .includes( t ) );
  const dragOver = e =>
  {
    if ( ! taxonDrag( e ) ) return;
    e .preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setDropping( true );
  }
  const dragLeave = e => { if ( ! e.currentTarget .contains( e.relatedTarget ) ) setDropping( false ); }
  const drop = async e =>
  {
    if ( ! taxonDrag( e ) ) return;
    e .preventDefault();
    setDropping( false );
    let taxon;
    try {
      taxon = await droppedTaxon( e.dataTransfer );
    } catch ( err ) {
      say( `Couldn't look up that taxon: ${ err.message }` );
      return;
    }
    say( taxon ? await compareInatTaxon( taxon ) : 'Drop a search result here.' );
  }

  return (
    <div class="compare-app">
      <header class="compare-header">
        <div class="side-toggle">
          {/* Both sides' names take the same space, the hidden one invisible, so the button stays put */}
          <span aria-live="polite">Showing: <span class="side-name">
            <For each={ [ 'dorsal', 'ventral' ] }>{ s => <span class={ { hidden: side() !== s } }>{ s }</span> }</For>
          </span></span>
          <button type="button" class="small" onClick={ () => setSide( s => s === 'dorsal' ? 'ventral' : 'dorsal' ) }>Flip</button>
        </div>
        <button type="button" class="small" onClick={ () => setAdding( true ) }>Add taxon…</button>
      </header>
      <div class={ [ 'columns', { dropping: dropping() } ] }
        onDragOver={ dragOver } onDragLeave={ dragLeave } onDrop={ drop }>
        <For each={ columns() } keyed={ c => c.name }>{ c => <Column column={ c } side={ side() } /> }</For>
        <Show when={ columns() .length === 0 }>
          <p class="columns-empty">Add taxa with “Add taxon…”, or send them from the explorer.</p>
        </Show>
      </div>
      <Show when={ message() }>
        <p class="toast" role="status">{ message() }</p>
      </Show>
      <Show when={ adding() }>
        <TaxonDialog onClose={ () => setAdding( false ) } />
      </Show>
    </div>
  );
}
