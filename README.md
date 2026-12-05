# Blue Ocean Attribute Extractor

Builds a Strategy Canvas from customer text. Attributes are extracted (TF-IDF + non-negative matrix
factorisation), scored by sentence sentiment, and every score opens to its evidence.
Runs entirely in the browser: no server, API key or login.

## Publish on GitHub Pages
1. Sign in at github.com, create a **public** repository named `blue-ocean`.
2. Choose **Add file > Upload files** and drag in everything in this folder (including `data`). Commit.
3. **Settings > Pages > Build and deployment**: Deploy from a branch, `main`, `/ (root)`. Save.
4. After a minute or two the tool is at `https://YOUR-USERNAME.github.io/blue-ocean/`.
5. Open that link in a private window to confirm it needs no login.

## Make the submission PDF
Open your published link, type your reflection, then click **Print / save as PDF**. The link fills in by itself.
In the print window turn off **Headers and footers**.

## Changing the published results
Load your data, check the results, write the recommendation and reflection, then use
**Download config.json** and **Download reviews.csv** and upload both into `data/`.
Anything in a public repository is public, including your reflection. Leave the reflection box
empty when downloading `config.json` if you would rather keep it only in the PDF.

## Data format
CSV (or gzipped CSV) with a company column (`airline`, `brand` or `company`) and a text column (`review`, `text`,
`content`). Optional: `date`, `rating`, `source`. Text can also be pasted into the page.
Credit your data source, set `sourceNote` in `data/config.json` to show it on the page,
and check the source's terms before republishing review text.

## Data included
`data/reviews.csv` holds Skytrax passenger reviews (2023-01-01 to 2026-04-02) taken from
https://github.com/MarkPhamm/skytrax_reviews_data. No license was seen there. The review text becomes
public when you publish this repository.

## Tests
`node test.js` checks the scoring arithmetic and parsing.
