import { For, Match, Show, Switch } from 'solid-js';
import { observationsUrl, taxonUrl } from './inaturalist.js';
import { TAXON_TYPE } from './compareList.js';

// The search results: a grid of the taxa observed, most observed first.  props.result is
//  { status: 'idle' | 'loading' | 'error' | 'done', total, taxa, search, error }, where search is the
//  nearbyTaxa query that found the taxa.  props.selected is the id of the selected taxon, if any, and
//  clicking a tile calls props.onSelect( id ).  Each tile links to its observations on
//  iNaturalist.  props.onCompare( taxon ), if given, sends a result to
//  the compare screen.

// Dragging a tile carries its taxon, for the compare screen, as well as its link
const dragStart = ( e, taxon ) =>
{
  const url = taxonUrl( taxon.id );
  e.dataTransfer .setData( TAXON_TYPE, JSON.stringify( taxon ) );
  e.dataTransfer .setData( 'text/uri-list', url );
  e.dataTransfer .setData( 'text/plain', url );
  e.dataTransfer.effectAllowed = 'copyLink';
}

const Tile = props => (
  <li class={ [ "tile", { selected: props.selected } ] }>
    <button type="button" class="pick" aria-pressed={ props.selected } draggable="true"
      onClick={ () => props.onSelect( props.taxon.id ) } onDragStart={ e => dragStart( e, props.taxon ) }>
      <span class="photo">
        <Show when={ props.taxon.photoUrl } fallback={ <span class="no-photo">No photo</span> }>
          <img src={ props.taxon.photoUrl } alt="" loading="lazy" draggable="false" />
        </Show>
        <span class="count" title="Observations">{ props.taxon.count .toLocaleString() }</span>
      </span>
      <span class="common">{ props.taxon.commonName ?? '' }</span>
      <span class="scientific">{ props.taxon.name }</span>
    </button>
    <a class="inat-link" href={ observationsUrl( props.search, props.taxon.id ) } target="_blank" rel="noopener"
      title="These observations on iNaturalist">↗ iNat</a>
    <Show when={ props.onCompare }>
      <button type="button" class="send-compare" title="Add to the comparison" aria-label={ `Add ${ props.taxon.name } to the comparison` }
        onClick={ () => props.onCompare( props.taxon ) }>+</button>
    </Show>
  </li>
);

export const Results = props => (
  <section class="results" aria-live="polite">
    <Switch>
      <Match when={ props.result.status === 'loading' }>
        <p class="status">Searching iNaturalist…</p>
      </Match>
      <Match when={ props.result.status === 'error' }>
        <p class="status error">Search failed: { props.result.error }</p>
      </Match>
      <Match when={ props.result.status === 'done' }>
        <Show when={ props.result.total === 0 }>
          <p class="status">Nothing observed there at that time of year.</p>
        </Show>
        <div class="scroller">
          <ul class="grid">
            <For each={ props.result.taxa }>{ t => <Tile taxon={ t } search={ props.result.search } selected={ t.id === props.selected }
              onSelect={ props.onSelect } onCompare={ props.onCompare } /> }</For>
          </ul>
        </div>
      </Match>
    </Switch>
  </section>
);
