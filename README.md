# Lep Guide

A web page for identifying butterflies (and later moths) from when and where they were seen. It doesn't identify anything itself: it shows photos of the species that iNaturalist users have recorded near that place at that time of year, in any year, most often seen first.

It runs entirely in the browser and has no server of its own.

## Using it

- **When:** scroll the calendar (drag it, use the mouse wheel, or use the arrow keys) to put a week in the middle, or click a week to move it there. The slider sets how many weeks on either side to include. The highlighted window always covers exactly those weeks, so the calendar stretches or squeezes to fit.
- **Where:** drag the map under the circle, or click a point to move it to the centre. Zooming changes the circle's radius on the ground.
- **Taxon:** start typing a name to search iNaturalist's taxa. The default is butterflies (Papilionoidea).
- **Compare** (screens at least 1200px wide): drag search results into the area on the right. Each one opens a panel that shows the species' [Butterflies of America](https://www.butterfliesofamerica.com/) pages, with up to three panels stacked one above another. A panel starts on the species' range map; its menu switches to a subspecies' specimen photos or, for a species with no subspecies, the species' own photos. Drop the same species twice to compare two of its subspecies. × closes a panel.
- **Search:** shows the results and puts the settings in the page's URL, so you can bookmark or share the search. Opening a link that has settings in it runs the search straight away.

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
pnpm build
```

The comparison panel uses `src/boa-index.json`, an index of Butterflies of America's [US & Canada images page](https://www.butterfliesofamerica.com/US-Can-images.htm). BOA doesn't allow other sites to fetch its pages, so the app can't read the page itself. To update the index, run `pnpm boa-index` and commit the result.

Pushing to `main` builds the site and publishes it to GitHub Pages under `/lep-guide/`.

Built with SolidJS 2.0 and Vite. Maps use MapLibre GL with OpenFreeMap tiles, and the data comes from the [iNaturalist API](https://api.inaturalist.org/v1/docs/).
