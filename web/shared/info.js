// The texts of the (i) buttons next to each panel's name: what the panel shows and everything you can do in it. They are shown as
// they are (a line is a paragraph); to change one, change it here. The key is the title of the panel.
export const INFO = {
  'Semantic sources': [
    'The sounds the atlas knows, one block per cluster of the data, in its own colour.',
    'Drag a block onto the Semantic playground to place its dot. Poly (or hold Ctrl) lets you click several blocks to select them: dragging one of them then drops all of them together, as the corners of a regular polygon.',
    'Double-click a block to rename it (Enter keeps the name, empty brings the original back); it is remembered for the next sessions.',
    'The selector at the top right switches to Presets: the playgrounds you saved (Edit mode of the playground, Save). Add empties the playground and puts that preset there; double-click a name to rename it.',
  ],
  'Atlas': [
    'The data of the model seen in 3D: each point is a real sound, in the colour of its source. The ring is the mean of the sources you selected; the orange point is the embedding being made now.',
    'Drag to rotate the view; the wheel zooms. Move (or hold Ctrl) makes a drag move the view instead of turning it. Reset (bottom left, while Move is on) brings the default view back. Rotate turns it slowly by itself.',
  ],
  'FX': [
    'Four effects on the sound you hear, after the model: Saturator, EQ, Reverb and Ring mod.',
    'The power button at the top of each effect switches it on and off. Drag an effect by its head to another place to change the order of the chain.',
    'Turn a knob by dragging up or down (hold Shift for fine control), or with the wheel. Double-click puts it back to its default; click its number to type a value.',
  ],
  'Semantic playground': [
    'Place sources as dots and move the control point: the embedding is the mean of the sources around it, so the sound goes from one to the other as you move.',
    'Press and move to steer the point. The selector chooses what a click does. Glide: the point travels to it in a straight line, in the time of the knob. Path: each click adds a numbered point on the gray area; the point goes to 1 and waits. Dotted lines join the points and show their time (the knob sets the time of a new line; click a time to type another). Play moves the point along the path; double-click a number to remove it. Click point 1 again to close the path (the last point is the first one too): Play then goes round until Stop; click 1 again to open it.',
    'Edit (or hold Ctrl) lets you drag the dots instead of steering (not in Path mode); Clear and Save appear at the bottom left. Double-click a dot to remove it.',
    'The gray area is the zone you can move in: the polygon of the sources.',
  ],
  'Structure playground': [
    'The part of the sound that the sources do not describe: its details, as a point on a disk. Drag the point to change them.',
    'Auto moves the point by itself, following how the data tends to change, with a new target every 1 / rate seconds (the knob next to it). While it is on, the point cannot be dragged.',
    'The Complexity button colours the disk by how complex the sound is, on a scale set by the whole dataset: dark is as simple as its simplest sounds, full orange as complex as its most complex. Calm, smooth contours mean simple; fine, turbulent detail means complex. The picture moves all the time; the pattern only changes when the sources change.',
  ],
  'Model': [
    'The generator. The menu at the top changes the model (it stops the sound first).',
    'NFE is the number of steps the model takes for each piece of sound: more is better and slower. CFG is how strongly it follows the embedding. Both apply when you release the knob.',
    'The log shows the load (green is faster than real time), the audio ahead of the player and the underruns. Volume sets the loudness; the meter shows the level of each channel.',
    'Play starts the sound, Stop ends it, and the red button records what you hear to a WAV file.',
  ],
  // Score mode
  'Score sources': [
    'The sounds of the model that you can use, grouped by cluster, in the colour of the cluster. Each one is a real moment of the data, with its audio.',
    'Click one to hear it. Drag one onto the Semantic playground to place it there, or straight onto the Timeline to make a clip of it.',
  ],
  'Score playground': [
    'Place several sources as dots, then move the point between them: It works as in Live.',
    'Press and move on the empty area to steer the point. Edit (or hold Ctrl) lets you drag the dots. Double-click a dot to remove it; double-click an empty place to make a new dot there: it stands for the mix that was under it.',
    'Score (or hold Shift) makes every dot, and the point, glow: now you can drag any of them onto the Timeline to make a clip.',
  ],
  'Timeline': [
    'The piece, from left to right. Each clip is one embedding (a source, or a mix of sources) held for its length; a new clip lasts 3 seconds.',
    'Drag a source, a dot or the point onto the timeline to add a clip. Drag a clip to move it, drag its right edge to change its length, double-click it to remove it.',
    'Between two clips the embedding goes from the one to the other across the gap, marked with the symbol ↝ (click it to set the speed; slerp for now; with no gap it is a cut). The scale fits the piece by itself, and generating renders from the first clip to the last.',
  ],
  'Score model': [
    'The model that makes the piece, and what you choose for it. NFE is the number of steps the generator takes for each part of the sound: more steps, better and slower. CFG is how strongly the sound follows the semantics.',
    'The seed makes a piece repeatable: the same score with the same seed makes the same sound. The dice picks a new one.',
    'Generate makes the whole piece in one pass and keeps it in Takes.',
  ],
  'Interpolation': [
    'How the sound goes from one clip to the next across the gap between them. Time runs from left to right (0 is the end of the first clip, 1 the start of the next); height is the position (0 is the first clip, 1 the next one).',
    'The curve is the polynomial through the dots. Double-click an empty place to add a dot, double-click a dot to remove it, drag a dot to move it. The two ends are fixed. Default puts the dots back.',
  ],
  'Score atlas': [
    'The atlas in 3-D, as in Live. When a take plays, the line is the path it followed through the atlas and the orange dot is where the sound is now.',
  ],
  'Takes': [
    'What you generated, newest first, each with the settings that made it. They are kept on disk, so they are here the next time too.',
    'Play one (a second press stops it; the atlas shows its path), download it as a wav, or remove it for good.',
  ],
  'Log': [
    'What the page is doing: the model that loaded and, when you generate, the report of the render. The top line says where the piece stands.',
  ],
};
