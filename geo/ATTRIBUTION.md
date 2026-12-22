# Little India map data

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The geographic extract is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

The bundled vector geometry came from [Overpass API](https://overpass.private.coffee/api/interpreter), with an OSM database timestamp of 2026-05-31 22:37:44 UTC. Coverage is 1.295–1.320° N and 103.843–103.869° E, with buildings extracted for the central 1.300–1.315° N and 103.847–103.861° E. The asset projects coordinates to local metres and rounds each vertex to the nearest metre. Road, path, land-use, building, park, and water geometries are derived from OSM. Each layer contains flat arrays of alternating x and y coordinates.

The installed `osm-mcp-server` corroborated Hotel Mi Rochor (OSM way 121874707), 74 Race Course Road (OSM way 372345049), and City Square Mall (OSM way 102429452). The route starts from the supplied hotel coordinate. The first heritage pin marks the reference address in the tour knowledge base. The second pin marks City Square Mall. Walking previews follow the local OSM graph with short connectors at the endpoints. The rail previews use schematic connections for the Rochor–Little India Downtown Line segment and Little India–Farrer Park North East Line segment. The progress marker simulates travel. These routes are illustrations for the tour and contain no live navigation or service information.

- [Land Transport Authority Downtown Line station list](https://www.lta.gov.sg/map/mrt/DTL/station_list.html)
- [Land Transport Authority North East Line station list](https://www.lta.gov.sg/map/mrt/NEL/station_list.html)

## Route geometry and distance estimates

| Leg | Mode | Bundled geometry in travel order | Approximate total |
| --- | --- | --- | ---: |
| Hotel Mi Rochor → 74 Race Course Road | Walk | OSM walking graph between the supplied hotel start and the OSM address pin | 862 m |
| Hotel Mi Rochor → 74 Race Course Road | Walk + MRT | 162 m on the OSM walking graph to Rochor Exit A, 674 m of schematic Downtown Line and station connectors to Little India Exit E, 224 m on the OSM walking graph to the address pin | 1,060 m |
| 74 Race Course Road → City Square Mall | Walk | OSM walking graph from the address pin to the OSM mall pin | 959 m |
| 74 Race Course Road → City Square Mall | Walk + MRT | 224 m on the OSM walking graph to Little India Exit E, 1,061 m of schematic North East Line and station connectors to Farrer Park Exit I, 117 m on the OSM walking graph to the mall pin | 1,401 m |

The walking lines were generated offline by connecting shared OSM highway nodes, preferring pedestrian links to larger roads, and snapping the supplied pins and mapped entrances to nearby edges. The short endpoint connectors are straight from each pin or entrance to its snapped point. The MRT legs use mapped OSM entrances for Rochor DT13, Little India DT12/NE7, and Farrer Park NE8, with hand-placed intermediate points that approximate the line between stations. The LTA lists above corroborate the station codes and consecutive stops. Schematic distance includes the connectors between street entrances and the illustrative track.

Distance estimates sum straight-line lengths between consecutive projected vertices of the bundled polyline. Totals are rounded independently of the rounded segment lengths in the table. The app displays remaining simulated distance as the full geometry length multiplied by the remaining progress fraction, rounded up to the next metre. Rail estimates reflect the illustrated geometry and include no travel-time, timetable, or actual track-length measurements.
