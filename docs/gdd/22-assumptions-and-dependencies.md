# 22. Assumptions and Dependencies

## Dependencies

- A WebGL-capable browser; Three.js for rendering (the only large runtime library).
- Netlify static hosting for releases and deploy previews.
- Blender (scripted, sandboxed) or Sculta for 3D models; a renderer for the victory video.
- Bot balance runs and headless tests for every rule change.
- Online co-op depends on a networking and hosting approach chosen in the game architecture document.

## Assumptions index

Items tagged `[ASSUMPTION]` or `[NOTE FOR DESIGNER]`, still open:

1. Online co-op pause rule: only the host pauses (§12); settle it with the co-op architecture.
2. Soundtrack style, length and phase behaviour (§17); settle it in epic 4.

## Notes for the designer

- Robots are still called people in the code (`Person`, `people`, `injured`); the game's text says robots.
- The old design doc's known gaps are fixed here: 13 building types, the Robot Factory and Truck Depot are one per zone, saves are version 8, the Detection Station is self-running, the map is the 3D world seen from above, and co-op is bot allies until online co-op lands.
