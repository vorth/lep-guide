# Compare screen

A screen for comparing mounted specimen photos of butterfly taxa side by side, using images from
[Butterflies of America](https://www.butterfliesofamerica.com/) (BoA). It lives at `/compare` in
the same app as the explorer (`/`), and can be open in its own window.

## Layout

- **Header**: one narrow row across the full width with
  - a "Showing: dorsal" (or ventral) label and a **Flip** button that switches sides, for the
    whole page. It isn't remembered: the page always opens on dorsal.
  - an **Add taxon…** button, which opens the taxon dialog.
- **Columns** fill the rest of the window, one per taxon.
  - All columns have the same width, between 200px and 300px.
  - When they don't fit, the set of columns scrolls sideways; the window itself never scrolls.
  - Each column has its taxon's common name (when BoA gives one) and scientific name at the top,
    with a close button (×), and below them its specimen images in a single column, which scrolls
    vertically within the column. A subspecies' own name (the last part of its scientific name) is
    in bold as well as italics.
  - Pinned specimens come first, then type specimens, with nothing between them.
  - Columns can be reordered by dragging their headers.
- Each specimen shows one image (dorsal or ventral, from the toggle), without its label (which is
  the image's tooltip). Images are scaled to the column width and load as they scroll into view.
- Clicking an image opens the BoA page it's on in a new tab, scrolled to the specimen: BoA's pages
  have no anchors for their images, so the link uses a text fragment (`#:~:text=`) matching the
  specimen's label, just below its dorsal image.

## The column list

- Each column is a species without subspecies, or a subspecies. Choosing a species that has
  subspecies adds one column for each of its subspecies.
- A taxon appears at most once. Adding one that's already there does nothing.
- The list is kept in localStorage, and shared between windows: a taxon added in one window
  appears in the others.

## Add taxon dialog

- A tree of BoA's taxonomy: superfamily, family, subfamily, tribe, subtribe, genus, subgenus,
  species, subspecies.
- Clicking a taxon makes it the selected one: the tree shows the path from the top down to it,
  each level's other taxa (collapsed), and the selected taxon's own subtaxa. Only one branch is
  open at a time.
- The dialog opens on the taxon last clicked, kept in localStorage (as its path of names, so if
  BoA's taxonomy changes it opens on the nearest taxon above it that's still there). The first time,
  it opens on the superfamily.
- **Select** is enabled when the selected taxon is a species or subspecies (and not every column it
  would add is already there). It adds the column(s) and closes the dialog. **Cancel** closes the
  dialog without adding anything.

## From the explorer

- Each search result has a button that adds it to the compare list, matched to BoA by its
  iNaturalist id (BoA's names differ from iNaturalist's in places), then by name. A result BoA
  doesn't have says so.
- The explorer's header links to the compare screen, opening it in its own window (reused if
  already open).
- Results can also be dragged onto the compare screen's columns.

## Data (dev server plugin, `boa-server.js`)

- `/boa/taxonomy.json`: the tree, from BoA's
  [US & Canada images page](https://www.butterfliesofamerica.com/US-Can-images.htm). Each taxon is
  a paragraph whose id gives its rank (`p1ssf` superfamily, `p1f` family, `p1sf` subfamily, `p1t`
  tribe, `p1st` subtribe, `p1g` genus, `p1sg` subgenus, `p9` species, `p9s` subspecies), in order,
  so each one's parent is the nearest higher rank above it. Each node has its rank, name, common
  name (`<i id=e>`), thumbnails page, iNaturalist id (`<a id=w>`), range map page, and children.
  Kept in `.cache/` and refreshed daily.
- `/boa/specimens?thumbs=<thumbnails page>`: `{ commonName, specimens: [ { kind, label, dorsal,
  ventral, page } ] }`, pinned specimens first, then type specimens; `page` is the page the
  specimen's photos are on.
  1. The taxon's thumbnails page links (title "taxon page") to its main page.
  2. The main page has the common name (in parentheses under the name), and links to one or more
     "Type Specimens photo collection" and "Pinned Specimens photo collection" pages, e.g.
     `danaus_p_plexippus_specimens1.htm` and `…2.htm`. Some taxa have none of one kind.
  3. On those pages each image is in its own table, with its label in the bold text of the row
     below (HTML comments removed first: some hide more bold text).
     - Pinned specimens come in pairs, dorsal then ventral, paired by position (labels within a
       pair occasionally differ by a typo). The label is the dorsal image's.
     - Type specimens come in pairs or in threes (dorsal, ventral, then a photo of the specimen's
       labels), varying within a page. Consecutive images with the same label are one or more
       specimens: split into threes if the count is a multiple of three, else into pairs. The
       photo of the labels isn't shown.
  4. Results are cached in memory while the server runs.
- Image URLs point straight at BoA, which serves them to other sites.
