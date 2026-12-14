# Cut software compatibility

Verified documentation: 2026-12-14. These are **export guidance profiles**, not machine drivers, blade presets or certifications. Never assume a successful parser import equals a safe physical cut.

| Profile | Export to use | Known qualification |
|---|---|---|
| Silhouette Cameo | DXF for Studio Basic; SVG for Designer+ | Software edition, not the cutter model, controls SVG availability. |
| Silhouette Portrait | DXF for Studio Basic; SVG for Designer+ | Choose the actual mat/work area for the model. The app's sheet choices are editable. |
| Cricut Maker | SVG recommended | Design Space desktop also imports DXF; the mobile apps do not support DXF. |
| Cricut Explore | SVG recommended | Same Design Space import distinction. |
| Brother ScanNCut | SVG / DXF through CanvasWorkspace | This app does not generate FCM or send files to hardware. |
| Generic / Custom | SVG or DXF R14 | Verify the receiving application's supported entities and mm interpretation. |

Primary references:

- [Silhouette: file types and features](https://silhouetteamerica.freshdesk.com/support/solutions/articles/35000282776)
- [Silhouette: Designer Edition](https://silhouetteamerica.freshdesk.com/support/solutions/articles/35000273383-designer-edition-features)
- [Cricut: image upload and file types](https://help.cricut.com/hc/en-us/articles/360009556313-How-to-upload-images-into-Design-Space)
- [Brother: CanvasWorkspace imports](https://support.brother.com/g/b/faqend.aspx?c=us&faqid=faqh00100928_000&lang=en&prod=hf_sdx225eus)

## Export contract

SVG: explicit mm dimensions, viewBox, ordered paths, nonzero winding for holes, no image/font/mask/filter/external dependencies. Physical transforms are baked. Curves survive simple safe preparation; union, offset, complex repair and region subtraction use flattened contours with the selected tolerance.

DXF: ASCII R14 (`AC1014`), `LWPOLYLINE`, closed flags, `$INSUNITS=4`, `$MEASUREMENT=1`, Y inverted into CAD coordinates. Curves are flattened with a millimeter tolerance. Coincident segments with matching endpoints are emitted once. A loop that shares an edge with an earlier entity is split into open runs where necessary. Individual color files retain their own boundaries. Partially coincident segments with different endpoints still require visual review. There has been **no actual Silhouette/Cricut/CanvasWorkspace import test** in this development environment; R14 interoperability remains a manual validation item. Some importers ignore the units header: measure a known 100 mm shape after import.

Layers share the full sheet bounds and origin; SVG and DXF per color are in ZIP. Common manual alignment marks and weeding boxes are copied into each layer. Some software trims empty viewBox margins or re-centers imports; use the common marks to verify position. Cross-color overlaps may be intentional for stacked HTV. Region subtraction is only performed when explicitly enabled. Shared segment warnings can indicate double cutting in combined output; use per-color exports or the explicit union/independent controls as appropriate. Material thickness, kerf, adhesive, pressing order and registration tolerances are not modeled.

HTV begins mirrored. The filename and SVG metadata say `MIRRORED` and the UI warns against a second mirror. Printable HTV, sublimation and DTF workflows vary: review their actual transfer instructions. Print/DTF modes start unmirrored and expose the switch.

Print & Cut exports a separate original raster/print PDF and vector contour. No simulated proprietary sensor marks are produced. Optional Cut Studio alignment marks are for manual multicolor assembly only.

## Required physical validation

Import and measure SVG/DXF in each intended software edition; verify holes, curves, layer origin, mirror, closed boundaries and actual mat limits. Print a scale ruler at 100%, test paper alignment, then cut scrap material and inspect fine features, shared edges, corners, pressure and weeding. Automated WebKit tests are not tests on a physical iPhone or cutter. No physical machine has been connected or tested.
