import * as fx from "../../../node_modules/panel-kit/lib/motion.js";
import { BLUR_LEVELS } from "../image-copies/pyramids.js";

export const UNIFORMS = `precision highp float;
varying vec2 vWorld;
uniform float uKind;      // 0 point, 1 directional
uniform vec3 uLight;      // point: the lamp (px); directional: unit vector towards the light
uniform float uFloor;
uniform vec2 uA;          // the wall's end a (px)
uniform vec2 uE;          // unit vector a → b
uniform vec2 uN;          // unit normal
uniform float uLen;
uniform float uHalf;      // half the thickness (px)
uniform float uBottom;
uniform float uTop;
uniform vec4 uAlpha;       // lift, gain, invert, gamma
uniform vec2 uFogCut;      // the fog's drawing: (Frost, threshold); Frost × density above the threshold is solid
uniform vec3 uTint;
uniform vec4 uBase;        // the base alone: rgb what it lets by (uPaint: its paint), w its density, 0 for none
uniform vec4 uFill;        // colour round the image, and how much of it (fillShare)
uniform float uSolid;      // 1: a solid stretch of wall (outside a doorway): all Fill
uniform float uPremult;   // 1: the image's texels are premultiplied
uniform sampler2D uImage;
uniform vec2 uTexSize;     // one copy of the image, in texels
uniform vec3 uRot;        // Rotation: cos, sin, the wall's length ÷ height
uniform vec3 uGrade;      // colour: gain, saturation, 1 / gamma
uniform vec2 uGrade2;     // colour: lift, invert
uniform vec2 uSight;      // Sight density, Sight tint
uniform vec2 uScale;      // share of the wall one copy covers (negative: mirrored)
uniform vec2 uOffset;
uniform float uSway;       // the lean at the top, a share of the wall
uniform float uMaxSteps;
uniform vec2 uCast;        // the heights that cast (px): a door leaf is cut by the lintel or the floor
uniform vec2 uURange;      // a door piece's slice of the image (0, 1 for a whole wall)
uniform float uLevels;     // thickened copies stacked in uImage (dilate); 1: the image alone
uniform float uBulb;       // the bulb: radius (px) for a lamp, tan of its angular radius for a directional light; 0 hard
uniform float uLightN;     // bulb points
uniform sampler2D uBlur;   // blurred copies (blurPyramid, laid out by pyramidLayout)
uniform vec4 uBlurRect[${BLUR_LEVELS}];
uniform vec2 uBlurSize;
uniform float uBlurLevels; // 0: none
uniform float uBlurPremult;
uniform float uAdd;        // 1: a piece of a line group: writes what it stops
// The panel kit's warp (fx.js), then Tile: 0 off, 1 repeat, 2 mirror.
${fx.fxUniformsGlsl("uFx")}uniform float uSS;         // 1: four samples a texel, averaged
uniform float uTexel;      // the mask's texel (world px)
uniform float uEye;        // 1: the eye shadow's pass, which reads magnified alpha edges sharp and takes Sight density and tint
uniform float uPaint;      // 1: the paint the view shows on the mural
uniform float uRows;       // rows stacked in uImage: the copies, then the pane map if uPane
uniform float uPane;       // 1: the last row is the pane map
uniform float uSoft;       // soft edges' width on the floor (px; 0 none)
uniform float uSoftFront;  // how far the fade at the wall's line reaches in front of it (px)
uniform vec3 uSoftFree;    // end a, end b, top and bottom: 1 fades out past the edge
uniform float uWayOn;      // 1: a door's piece; the walls round its doorway follow (wayStops)
uniform vec4 uWay;         // the door's line: an end, and the unit vector along it
uniform float uWayLen;
uniform vec3 uWayStart;    // the wall beside each end: how far it runs (0: none), its bottom and top
uniform vec3 uWayEnd;
uniform vec4 uWayLintel;   // the wall below the doorway and the wall above it: bottom and top of each`;
