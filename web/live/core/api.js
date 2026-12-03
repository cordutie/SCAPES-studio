// The functions of the server (demo/live_api.py), as the page calls them. `server` is Gradio's object.
export function makeApi(server) {
  return {
    boot: () => server.boot(0),
    models: () => server.models(0),
    loadModel: (name, switches) => server.load_model({name, ...(switches || {})}),     // {surrogate} or {device}
    live: (state) => server.live(state),
    project: (state) => server.project(state),
    priorStep: (state) => server.prior_step(state),
    rename: (state) => server.rename(state),
    presets: () => server.list_presets(0),
    savePreset: (state) => server.save_preset(state),
    renamePreset: (state) => server.rename_preset(state),
    deletePreset: (state) => server.delete_preset(state),
    tracePath: (state) => server.trace_path(state),
  };
}
