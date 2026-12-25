import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js';
import {
  addPanel, chooseSubspecies, MAX_PANELS, panelDetail, panels, removePanel, savePanels,
  SPECIES_THUMBNAILS, TAXON_TYPE,
} from './compare.js';
import { fetchTaxon } from './inaturalist.js';

// The comparison panel, beside the rest on wide screens.  It starts as one drop area; each
//  result tile (or iNaturalist taxon link) dropped there opens a panel above it showing the
//  species' Butterflies of America pages, and the drop area shrinks to the bottom.  With
//  three panels there's no room for more, and the drop area goes.

const MESSAGE_MS = 4000;

// The taxon being dropped: a result's, or one looked up from an iNaturalist link
const droppedTaxon = async dt =>
{
  const data = dt .getData( TAXON_TYPE );
  if ( data ) return JSON.parse( data );
  const text = dt .getData( 'text/uri-list' ) || dt .getData( 'text/plain' );
  const id = text .match( /inaturalist\.org\/taxa\/(\d+)/ ) ?.[ 1 ];
  return id ? fetchTaxon( Number( id ) ) : null;
}

const Panel = props =>
{
  const panel = () => props.panel();
  const detail = () => panelDetail( panel() );
  const hasSubspecies = () => panel().species.subspecies.length > 0;
  return (
    <section class="compare-pane">
      <header>
        <Show when={ panel().taxon.photoUrl }>
          <img src={ panel().taxon.photoUrl } alt="" draggable={ false } />
        </Show>
        <span class="names">
          <span class="common">{ panel().taxon.commonName ?? '' }</span>
          <i class="scientific">{ panel().taxon.name }</i>
        </span>
        <select aria-label={ hasSubspecies() ? 'Subspecies' : 'Show' }
          onChange={ e => chooseSubspecies( panel().key, e.currentTarget.value ) }>
          <option value="" selected={ ! panel().subspecies }>Range map</option>
          <Show when={ hasSubspecies() } fallback={
            <option value={ SPECIES_THUMBNAILS } selected={ panel().subspecies === SPECIES_THUMBNAILS }>Thumbnails</option>
          }>
            <For each={ panel().species.subspecies }>
              { s => <option value={ s.name } selected={ s.name === panel().subspecies }>{ s.name }</option> }
            </For>
          </Show>
        </select>
        <button type="button" class="remove" title="Close" aria-label="Close"
          onClick={ () => removePanel( panel().key ) }>×</button>
      </header>
      <iframe src={ detail().url } title={ `${ panel().taxon.name }, ${ detail().label }` } />
    </section>
  );
}

const DropArea = props =>
{
  const [ dropping, setDropping ] = createSignal( false );
  const [ message, setMessage ] = createSignal( null );
  let messageTimer;

  const say = text =>
  {
    setMessage( text );
    clearTimeout( messageTimer );
    messageTimer = setTimeout( () => setMessage( null ), MESSAGE_MS );
  }

  const dragOver = e =>
  {
    e .preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setDropping( true );
  }
  const dragLeave = e =>
  {
    // Not when moving between the area's own parts
    if ( ! e.currentTarget .contains( e.relatedTarget ) ) setDropping( false );
  }
  const drop = async e =>
  {
    e .preventDefault();
    setDropping( false );
    let taxon;
    try {
      taxon = await droppedTaxon( e.dataTransfer );
    } catch ( err ) {
      say( `Couldn't look up that taxon: ${ err.message }` );
      return;
    }
    if ( ! taxon ) {
      say( 'Drop a search result here.' );
      return;
    }
    const why = await addPanel( taxon );
    if ( why ) say( why );
  }

  onCleanup( () => clearTimeout( messageTimer ) );

  return (
    <div class={ [ 'compare-drop', { dropping: dropping(), alone: props.alone } ] }
      onDragOver={ dragOver } onDragLeave={ dragLeave } onDrop={ drop }>
      <p class="drop-hint">
        { props.alone ? 'Drag search results here to compare them' : 'Drop another to compare' }
      </p>
      <Show when={ message() }>
        <p class="drop-message" role="status">{ message() }</p>
      </Show>
    </div>
  );
}

export const Compare = () =>
{
  createEffect( panels, savePanels );

  return (
    <aside class="compare">
      <For each={ panels() } keyed={ p => p.key }>{ panel => <Panel panel={ panel } /> }</For>
      <Show when={ panels() .length < MAX_PANELS }>
        <DropArea alone={ panels() .length === 0 } />
      </Show>
    </aside>
  );
}
