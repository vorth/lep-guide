# Lep Guide

A web page for identifying butterflies (and later moths) from when and where they were seen. It doesn't identify anything itself: it shows photos of the species that iNaturalist users have recorded near that place at that time of year, in any year, most often seen first.

It has a second screen for comparing mounted specimen photos from [Butterflies of America](https://www.butterfliesofamerica.com/) (BoA) side by side.

The compare screen needs Vite's dev server, which fetches what it needs from BoA, so it only works when the app runs on your own computer. The explorer also works as a static site (it's published on GitHub Pages), without the compare screen or the buttons that lead to it.

## Using it

- **When:** scroll the calendar (drag it, use the mouse wheel, or use the arrow keys) to put a week in the middle, or click a week to move it there. The slider (or the mouse wheel over it) sets how many weeks on either side to include, more towards the bottom. The highlighted window always covers exactly those weeks: the calendar stretches or squeezes to fit, down to ± 1 week and out to a year, and beyond those the window shrinks or grows instead.
- **Where:** drag the map under the circle, or click a point to move it to the centre. Zooming changes the circle's radius on the ground.
- **Base taxon:** start typing a name to search iNaturalist's taxa, or use **Browse Taxonomy…** (or ↑ in the field) to move up and down iNaturalist's taxonomy from the current taxon. Dropping an iNaturalist taxon link on the field browses from that taxon. The default is butterflies (Papilionoidea).
- **Compare:** the + on a result adds it to the compare screen (a species with subspecies adds each of its subspecies). **Compare specimens ↗** opens that screen in a window of its own; results can also be dragged onto it.
- **Results** follow the settings: they're searched again once the calendar or map has been still for a moment (so a drag or zoom is searched when it stops, not along the way), or as soon as a taxon is chosen. Each search puts the settings in the page's URL, so you can bookmark or share it.

## The compare screen

At `/compare`: one column per species or subspecies, each with its BoA pinned specimen photos and then its type specimen photos. Clicking a photo opens its BoA page. **Flip** switches every column between dorsal and ventral; the label beside it says which is showing. **Add taxon…** opens BoA's taxonomy to pick from. Drag a column's header to move it; × closes it. The columns are remembered, and shared by every window of the app. The details are in [docs/compare-spec.md](docs/compare-spec.md).

## URL parameters

| Parameter | Meaning | Default |
|---|---|---|
| `t` | time, UTC ISO 8601 (e.g. `2026-07-15T18:00:00Z`) | now |
| `lat`, `lng` | centre of the search | device position, else last used, else Lincoln, NE |
| `km` | radius in kilometres | last used, else 1 |
| `wks` | weeks either side (0–26; 26 means the whole year) | last used, else 1 |
| `taxon` | iNaturalist taxon id | last used, else 47224 (butterflies) |

## Development

```sh
pnpm install
pnpm dev
```

Then open the address it prints.

Butterflies of America doesn't allow other sites to fetch its pages, so the dev server does it for the app (`boa-server.js`):

- `/boa/taxonomy.json` is BoA's taxonomy, from its [US & Canada images page](https://www.butterfliesofamerica.com/US-Can-images.htm): each taxon's rank, name, common name, thumbnails page and iNaturalist id. It's kept in `.cache/` and refreshed after a day; delete the file to refresh it sooner.
- `/boa/specimens?thumbs=<thumbnails page>` is a taxon's type and pinned specimen photos, with their labels.
- `/boa/ranges?map=<range map page>` is each subspecies' range as H3 cells, from the data behind BoA's range map. Nothing uses it at the moment.
- `/boa/status` answers `{ "ok": true }`. The app asks for it once, and shows its BoA features only if it answers.

`pnpm build` makes the static site for GitHub Pages (under `/lep-guide/`), and `pnpm preview` serves it, without the BoA routes. Pushing to `main` builds and publishes it to the `gh-pages` branch (`.github/workflows/main.yml`).

Built with SolidJS 2.0 and Vite. Maps use MapLibre GL with OpenFreeMap tiles, ranges are compared with [H3](https://h3geo.org/), and the data comes from the [iNaturalist API](https://api.inaturalist.org/v1/docs/).
