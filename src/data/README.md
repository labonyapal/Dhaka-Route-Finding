# Mirpur road graph data

`mirpurGraph.js` is the app's current curated core-corridor fallback. It is not a complete street-level or live-closure survey.

To generate a denser topology from OpenStreetMap for the configured Mirpur bounding box:

```sh
npm run osm:mirpur:download
npm run graph:mirpur
npm test
```

The downloader saves the Overpass JSON at `data/raw/mirpur.osm.json`. The generator rewrites `src/data/mirpurGraph.js`, preserving every vertex referenced by included road ways, shared-node intersections, one-way direction, barrier/restricted nodes, and restricted/construction road segments. Edge `baseWeight` is geodesic segment length in meters; it does not represent surveyed travel time. Traffic and waterlogging values default to neutral/unknown unless tagged in the source extract.

The generated graph's completeness is limited to OpenStreetMap coverage and tags in the downloaded extract. Inspect and retain the source extract when reproducibility or verification matters. Do not interpret missing closure tags as proof a road is open.
