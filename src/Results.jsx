import { For, Match, Show, Switch } from 'solid-js';
import { taxonUrl } from './inaturalist.js';
import { TAXON_TYPE } from './compare.js';

// The search results: a grid of the taxa observed, most observed first.  props.result is
//  { status: 'idle' | 'loading' | 'error' | 'done', total, taxa, error }.

// Dragging a tile carries its taxon, for the comparison panel, as well as its link
const dragStart = ( e, taxon ) =>
{
  const url = taxonUrl( taxon.id );
  e.dataTransfer .setData( TAXON_TYPE, JSON.stringify( taxon ) );
  e.dataTransfer .setData( 'text/uri-list', url );
  e.dataTransfer .setData( 'text/plain', url );
  e.dataTransfer.effectAllowed = 'copyLink';
}

const Tile = props => (
  <li class="tile">
    <a href={ taxonUrl( props.taxon.id ) } target="_blank" rel="noopener"
      onDragStart={ e => dragStart( e, props.taxon ) }>
      <div class="photo">
        <Show when={ props.taxon.photoUrl } fallback={ <div class="no-photo">No photo</div> }>
          <img src={ props.taxon.photoUrl } alt="" loading="lazy" />
        </Show>
        <span class="count" title="Observations">{ props.taxon.count .toLocaleString() }</span>
      </div>
      <span class="common">{ props.taxon.commonName ?? '' }</span>
      <span class="scientific">{ props.taxon.name }</span>
    </a>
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
            <For each={ props.result.taxa }>{ t => <Tile taxon={ t } /> }</For>
          </ul>
        </div>
      </Match>
    </Switch>
  </section>
);
