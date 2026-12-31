// The engine's side of a GDScript file: which engine calls have an effect
// outside the program, and which methods the engine itself calls. Data only,
// from the Godot 4 class reference. An engine call no row names has no
// effectKind, which says "not known to have one", never "has none".

const WHOLE_CLASS = {
  FileAccess: "fs", DirAccess: "fs", ResourceSaver: "fs",
  HTTPClient: "http",
};
const EXACT = {
  "OS.execute": "subprocess", "OS.execute_with_pipe": "subprocess", "OS.create_process": "subprocess",
  "OS.create_instance": "subprocess", "OS.shell_open": "subprocess",
  "OS.move_to_trash": "fs",
  print: "log", prints: "log", printt: "log", printraw: "log", printerr: "log", print_rich: "log",
  print_debug: "log", push_error: "log", push_warning: "log",
};

/** The effect of an ENGINE call, or null. The linker asks only after it has
 *  settled that no project definition owns the name. */
export function effectKindForCallee(callee) {
  if (EXACT[callee]) return EXACT[callee];
  const dot = callee.indexOf(".");
  return dot > 0 ? WHOLE_CLASS[callee.slice(0, dot)] ?? null : null;
}

/** Methods the engine calls when a script's node or object enters the game, in
 *  the order it calls them. A scene's walk starts here. */
export const START_CALLBACKS = ["_init", "_enter_tree", "_ready"];

/** ...and the ones it calls while the node lives. */
export const LIVE_CALLBACKS = [
  "_process", "_physics_process", "_input", "_shortcut_input", "_unhandled_input", "_unhandled_key_input",
  "_gui_input", "_draw", "_integrate_forces", "_notification", "_exit_tree",
];

export const ENGINE_CALLBACKS = [...START_CALLBACKS, ...LIVE_CALLBACKS];

/** Virtual methods of common engine classes: the engine calls them when a script
 *  overrides one. Used only to say "called by the engine", never to start a walk. */
export const ENGINE_VIRTUALS = [
  "_get", "_set", "_get_property_list", "_validate_property", "_property_can_revert", "_property_get_revert", "_to_string",
  "_get_configuration_warnings", "_get_minimum_size", "_get_tooltip", "_make_custom_tooltip", "_has_point",
  "_can_drop_data", "_drop_data", "_get_drag_data", "_structured_text_parser", "_input_event", "_mouse_enter", "_mouse_exit",
  "_pressed", "_toggled", "_initialize", "_finalize", "_physics_frame", "_get_draw_rect", "_draw_rect",
  "_get_stream_name", "_instantiate_playback", "_mix", "_start", "_stop", "_seek", "_is_playing", "_static_init",
];

/** The engine's VALUE types: a script cannot extend one, so a value typed as
 *  one has the engine's methods and no others. */
export const VALUE_TYPES = new Set([
  "bool", "int", "float", "String", "StringName", "NodePath", "Vector2", "Vector2i", "Vector3", "Vector3i", "Vector4", "Vector4i",
  "Rect2", "Rect2i", "Transform2D", "Transform3D", "Plane", "Quaternion", "AABB", "Basis", "Projection", "Color", "RID",
  "Callable", "Signal", "Array", "Dictionary", "PackedByteArray", "PackedInt32Array", "PackedInt64Array", "PackedFloat32Array",
  "PackedFloat64Array", "PackedStringArray", "PackedVector2Array", "PackedVector3Array", "PackedVector4Array", "PackedColorArray",
]);
