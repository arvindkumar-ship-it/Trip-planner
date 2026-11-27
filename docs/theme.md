# Raahgir theme: a Rajasthani painted folio

Raahgir looks like a page from a Rajasthani painted manuscript, with the textiles of the same land laid around it. Each surface borrows one living craft, so nothing on screen is generic decoration:

| Craft | Where it comes from | Where it is used |
| --- | --- | --- |
| Wasli paper and chintz | handmade miniature paper; the Sanganer and Bagru floral vine print | page background: a dense wandering bel, washed back so text reads |
| Ogee jaal | the onion-arch lattice of Mughal and Rajput textiles, a buta in every cell | the landing hero and the planner hero (red, olive and sage), "How it works" (bottle green and gold) |
| Paisley (keri, buta) | Kashmiri and Rajasthani printed paisley | the FAQ section, on indigo |
| Damask | the same buta, tonal on deep maroon with gold | the agency section and the app sidebar |
| Mughal and blue-pottery tiles | Jaipur's cobalt and turquoise glazed tiles | "Why you can trust the plan" |
| Kinari | the narrow woven border of a saree | along the top edge of every card |
| Mehrab and cartouche | the arched niche and the framed title plaque of manuscripts | the hero text panel, the step cards, every section title on a patterned ground |
| Hashiya | the painted margin of Mewar and Bundi miniatures | bands above heroes, edges of tinted sections, the footer's top edge |
| Jadwal | the gold rule a painter draws inside the paper's edge | every card, panel and button (`box-shadow`, no image) |
| Konia | painted corner pieces of a frame | `rg-folio` cards: plan preview, sign-in, quotes |
| Jharokha | the cusped Rajput window arch | crowns the plan preview and the sign-in card; arched photo frames |
| Bel | the flowering creeper of manuscript borders | under every section title and as a divider |
| Gota-patti | gold ribbon leaves stitched on an odhni's edge | hanging from the header |
| Leheriya | Jaipur's diagonal tie-dye waves | the stripe on top of the header and sidebar, the "Most families" ribbon's edges |
| Bandhani | tied-dot cloth of Sikar and Jodhpur | the closing call-to-action, a plain red cartouche set in a field of dots |
| Ajrakh | indigo and madder resist print of Barmer | the footer cloth |
| Mandana | lime-on-ochre floor and wall art | empty states (in red ochre) and the footer corner (in lime) |
| Jaali | carved stone lattice | side lanes of a split, bands, photo placeholders |
| Blue pottery | Jaipur's cobalt and turquoise glaze | medallions behind the Devanagari step numerals |
| Pichwai | Nathdwara temple hangings with lotus ponds | the base of every hero |

Colours are the mineral pigments of miniature painting: hirmichi (red ochre) for the primary action, sindoor, peori (Indian yellow), shell gold, lapis, malachite, lotus pink, and Ajrakh's indigo and madder. They keep their meaning: one pigment per traveller, indigo for a split, malachite for rest, peori for a warning, lapis for information. Text is always lamp-black ink on paper; every text and background pair passes WCAG AA (the lowest is 6:1).

Type is Cardo for titles (a classical face drawn from early printed books, used here as a calligrapher would letter a heading) and Crimson Text for reading. Both are under the SIL Open Font License and ship with the app in `web/public/fonts/` (subset to Latin, about 230 KB in total, licence files alongside). Devanagari (राहगीर, step numerals) uses the reader's system Devanagari font.

All artwork is original SVG drawn for Raahgir by two scripts: `web/scripts/ornaments.py` (bands, frames and small pieces) and `web/scripts/patterns.py` (the dense all-over grounds). Run either with `python3 web/scripts/<name>.py web/public/raahgir-theme/assets` to redraw after changing a colour or motif. The pattern files are large as text but the server gzips them (chintz goes from 288 KB to 10 KB). The motifs are traditional and belong to everyone; nothing is copied from a stock image, so there is nothing to license or pay for.

## Files

```
web/public/raahgir-theme/
  theme.css                 the ornament classes (rg-*), loaded from index.html
  assets/buti.svg           page print (tile)
  assets/hashiya.svg        painted margin band (tile)
  assets/bel.svg            flowering creeper (tile)
  assets/gota.svg           gold leaf trim (tile)
  assets/leheriya.svg       tie-dye waves (tile)
  assets/bandhani.svg       tied dots, on a red ground (tile)
  assets/ajrakh.svg         indigo and madder print (tile)
  assets/jaali.svg          stone lattice (tile)
  assets/mandana-geru.svg   chowk in red ochre, for paper
  assets/mandana-lime.svg   chowk in lime, for dark grounds
  assets/konia-*.svg        four corner pieces
  assets/jharokha.svg       cusped arch crown
  assets/rosette.svg        blue-pottery medallion
  assets/phool.svg          lotus bud, for eyebrows and list marks
  assets/pichwai.svg        lotus pond band (tile, 600 wide)
web/public/fonts/           Cardo and Crimson Text (WOFF) with their OFL licences
web/src/styles/tokens.css   pigments, paper, type, shape
web/src/styles/heritage.css how each component wears the theme (loaded last)
```

## Classes

| Class | Result |
| --- | --- |
| `rg-theme` on `<body>` | wasli paper with grain and Sanganeri buti |
| `rg-hero` (+ `rg-hero--compact`) | deeper folio, hashiya on top, Pichwai pond at the base |
| `rg-section-title` (+ `--center`) | bel creeper under the heading |
| `rg-divider` on `<hr>` | full-width creeper |
| `rg-band` (+ `--rose`, `--sage`, `--lavender`) | jaali-screened panel with a painted rule inside the edge |
| `rg-card` + `data-cat` | paper leaf with its jadwal; the category pigment down the spine |
| `rg-folio` | gold konia ornaments in the four corners (add to an `rg-card`) |
| `rg-arch` | a jharokha arch crowning the element (leaves 56 px above it) |
| `rg-ground` + `rg-ground--jaal`, `--green`, `--paisley`, `--damask`, `--tiles` | a whole section printed like cloth, closed top and bottom by a hashiya; titles on it sit in cartouches, cards stay paper |
| `rg-cartouche` | a cream title plaque with gold and hirmichi frames |
| `rg-mehrab` | an arched niche shape for a panel |
| `rg-chip` + `data-cat` | pigment wash with ink-dark text |
| `rg-photo` + `data-cat` | arched jharokha frame for a destination photo |
| `rg-hashiya`, `rg-gota`, `rg-leheriya` | the bands on their own, for any edge |
| `rg-bandhani`, `rg-ajrakh` | cloth grounds with cream text |
| `rg-route` | gold dotted route with sindoor stop medallions |
| `rg-rosette` | blue-pottery medallion behind a numeral |
| `rg-empty` | mandana above an empty-state message |
| `rg-footer` | Ajrakh cloth with a hashiya edge and a lime mandana in the corner |

Categories (`data-cat`): `heritage` hirmichi, `nature` malachite, `spiritual` peori, `coast` lapis (lakes and viewpoints), `food` lotus, `adventure` turquoise. Use the same category for the same kind of place everywhere.

## Rules that keep it authentic, not costume

- Grounds are rich, words are calm. Every section is a different cloth (jaal, paisley, damask, tiles, bandhani, Ajrakh), but text always sits on paper: a cartouche, a mehrab, a card, or the washed chintz with a paper halo.
- One craft per surface. A card does not get bandhani and Ajrakh and a hashiya; it gets its jadwal and kinari, and only important cards get konia corners or an arch.
- Corners are cut square, as paper is. Only arches and medallions are curved.
- No clip-art symbols (diyas, Om, Ganesh, generic mandalas, elephants). Every motif here has a named craft and region.

## Photos

`rg-photo` frames are for destination pictures from your own data or images you have the rights to (your own photos, Unsplash or Pexels under their licences, or tourism-board images that allow reuse). Don't hot-link search results.

## Accessibility

- All text and background pairs pass WCAG AA.
- The Devanagari step numerals are `aria-hidden`; screen readers hear "Step 1".
- Decorative bands are CSS backgrounds or `aria-hidden` elements, so screen readers skip them. Print hides the bands and the page texture.
- Hover effects respect `prefers-reduced-motion`.
