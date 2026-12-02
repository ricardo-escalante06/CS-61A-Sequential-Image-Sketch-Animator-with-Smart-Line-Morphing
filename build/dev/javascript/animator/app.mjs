//# sourceMappingURL=app.mjs.map
import * as $float from "../gleam_stdlib/gleam/float.mjs";
import * as $int from "../gleam_stdlib/gleam/int.mjs";
import * as $list from "../gleam_stdlib/gleam/list.mjs";
import * as $result from "../gleam_stdlib/gleam/result.mjs";
import * as $lustre from "../lustre/lustre.mjs";
import * as $attr from "../lustre/lustre/attribute.mjs";
import * as $effect from "../lustre/lustre/effect.mjs";
import * as $element from "../lustre/lustre/element.mjs";
import * as $html from "../lustre/lustre/element/html.mjs";
import * as $event from "../lustre/lustre/event.mjs";
import * as $builtins from "./builtins.mjs";
import * as $data from "./data.mjs";
import * as $drawing from "./drawing.mjs";
import * as $editor from "./editor.mjs";
import * as $errors from "./errors.mjs";
import {
  Ok,
  Error,
  List$Empty$const as $List$Empty$const,
  prepend as listPrepend,
  CustomType as $CustomType,
  makeError,
} from "./gleam.mjs";
import * as $parser from "./parser.mjs";
import * as $render from "./render.mjs";
import * as $shape from "./shape.mjs";

const FILEPATH = "src/app.gleam";

export class Model extends $CustomType {
  constructor(source, code_open, output, shape_slider, speed, drawings, selected) {
    super();
    this.source = source;
    this.code_open = code_open;
    this.output = output;
    this.shape_slider = shape_slider;
    this.speed = speed;
    this.drawings = drawings;
    this.selected = selected;
  }
}
export const Model$Model = (source, code_open, output, shape_slider, speed, drawings, selected) =>
  new Model(source, code_open, output, shape_slider, speed, drawings, selected);
export const Model$isModel = (value) => value instanceof Model;
export const Model$Model$source = (value) => value.source;
export const Model$Model$0 = (value) => value.source;
export const Model$Model$code_open = (value) => value.code_open;
export const Model$Model$1 = (value) => value.code_open;
export const Model$Model$output = (value) => value.output;
export const Model$Model$2 = (value) => value.output;
export const Model$Model$shape_slider = (value) => value.shape_slider;
export const Model$Model$3 = (value) => value.shape_slider;
export const Model$Model$speed = (value) => value.speed;
export const Model$Model$4 = (value) => value.speed;
export const Model$Model$drawings = (value) => value.drawings;
export const Model$Model$5 = (value) => value.drawings;
export const Model$Model$selected = (value) => value.selected;
export const Model$Model$6 = (value) => value.selected;

export class SetCodeFor extends $CustomType {
  constructor($0, $1) {
    super();
    this[0] = $0;
    this[1] = $1;
  }
}
export const Msg$SetCodeFor = ($0, $1) => new SetCodeFor($0, $1);
export const Msg$isSetCodeFor = (value) => value instanceof SetCodeFor;
export const Msg$SetCodeFor$0 = (value) => value[0];
export const Msg$SetCodeFor$1 = (value) => value[1];

export class SetShapeSlider extends $CustomType {
  constructor($0) {
    super();
    this[0] = $0;
  }
}
export const Msg$SetShapeSlider = ($0) => new SetShapeSlider($0);
export const Msg$isSetShapeSlider = (value) => value instanceof SetShapeSlider;
export const Msg$SetShapeSlider$0 = (value) => value[0];

export class SetSpeed extends $CustomType {
  constructor($0) {
    super();
    this[0] = $0;
  }
}
export const Msg$SetSpeed = ($0) => new SetSpeed($0);
export const Msg$isSetSpeed = (value) => value instanceof SetSpeed;
export const Msg$SetSpeed$0 = (value) => value[0];

export class SelectDrawing extends $CustomType {
  constructor($0) {
    super();
    this[0] = $0;
  }
}
export const Msg$SelectDrawing = ($0) => new SelectDrawing($0);
export const Msg$isSelectDrawing = (value) => value instanceof SelectDrawing;
export const Msg$SelectDrawing$0 = (value) => value[0];

export class ToggleCode extends $CustomType {}
export const Msg$ToggleCode$const = new ToggleCode();
export const Msg$ToggleCode = () => Msg$ToggleCode$const;
export const Msg$isToggleCode = (value) => value instanceof ToggleCode;

const blank_drawing = "fn draw(shape_slider: Int) -> List(Path) {\n  []\n}\n";

const new_drawing_option = "__create_new_drawing__";

export const public_url = "";

export const include_app_in_gallery = false;

export const video_url = "";

export const include_video_in_gallery = false;

function run_source(shape_slider, source) {
  let $ = $parser.parse_program(source, $builtins.global_frame());
  if ($ instanceof Ok) {
    let program = $[0];
    let _pipe = $drawing.try_draw(shape_slider, program);
    return $result.map_error(_pipe, $errors.error_message);
  } else {
    return $;
  }
}

function animate(source, shape_slider, speed) {
  let $ = run_source(shape_slider, source);
  if ($ instanceof Ok) {
    let paths = $[0];
    let rendered_paths = $list.map(
      paths,
      (path) => { return $render.render_path(path, "#89ddff"); },
    );
    return [
      "",
      $effect.from(
        (_) => {
          $render.set_drawing(rendered_paths);
          $render.reset_clock();
          return $render.set_speed(speed);
        },
      ),
    ];
  } else {
    let message = $[0];
    return [
      message,
      $effect.from(
        (_) => {
          $render.set_drawing($List$Empty$const);
          $render.reset_clock();
          return $render.set_speed(speed);
        },
      ),
    ];
  }
}

export function init(_) {
  let drawings = $data.load_library();
  let selected = $data.load_selected(drawings);
  let source = $data.source_for(drawings, selected);
  let $ = animate(source, 10, 1.0);
  let initial_output = $[0];
  let initial_action = $[1];
  return [
    new Model(source, true, initial_output, 10, 1.0, drawings, selected),
    $effect.batch(
      listPrepend(
        $editor.mount(
          source,
          (text) => { return new SetCodeFor(selected, text); },
        ),
        listPrepend(initial_action, $List$Empty$const),
      ),
    ),
  ];
}

function open_drawing(model, name, drawings) {
  let source = $data.source_for(drawings, name);
  $data.save_selected(name);
  let $ = animate(source, model.shape_slider, model.speed);
  let output = $[0];
  let action = $[1];
  return [
    new Model(
      source,
      model.code_open,
      output,
      model.shape_slider,
      model.speed,
      drawings,
      name,
    ),
    $effect.batch(
      listPrepend(
        $editor.mount(source, (text) => { return new SetCodeFor(name, text); }),
        listPrepend(action, $List$Empty$const),
      ),
    ),
  ];
}

export function update(model, msg) {
  if (msg instanceof SetCodeFor) {
    let name = msg[0];
    let text = msg[1];
    let $ = name === model.selected;
    if ($) {
      let drawings = $data.upsert(model.drawings, name, text);
      $data.save_library(drawings);
      let $1 = animate(text, model.shape_slider, model.speed);
      let output = $1[0];
      let action = $1[1];
      return [
        new Model(
          text,
          model.code_open,
          output,
          model.shape_slider,
          model.speed,
          drawings,
          model.selected,
        ),
        action,
      ];
    } else {
      return [model, $effect.none()];
    }
  } else if (msg instanceof SetShapeSlider) {
    let text = msg[0];
    let $ = $int.parse(text);
    if ($ instanceof Ok) {
      let value = $[0];
      let $1 = animate(model.source, value, model.speed);
      let output = $1[0];
      let action = $1[1];
      return [
        new Model(
          model.source,
          model.code_open,
          output,
          value,
          model.speed,
          model.drawings,
          model.selected,
        ),
        action,
      ];
    } else {
      return [model, $effect.none()];
    }
  } else if (msg instanceof SetSpeed) {
    let text = msg[0];
    let _block;
    let $ = $float.parse(text);
    if ($ instanceof Ok) {
      _block = $;
    } else {
      let $1 = $int.parse(text);
      if ($1 instanceof Ok) {
        let value = $1[0];
        _block = new Ok($int.to_float(value));
      } else {
        _block = new Error(undefined);
      }
    }
    let parsed = _block;
    if (parsed instanceof Ok) {
      let value = parsed[0];
      return [
        new Model(
          model.source,
          model.code_open,
          model.output,
          model.shape_slider,
          value,
          model.drawings,
          model.selected,
        ),
        $effect.from((_) => { return $render.set_speed(value); }),
      ];
    } else {
      return [model, $effect.none()];
    }
  } else if (msg instanceof SelectDrawing) {
    let name = msg[0];
    let $ = name === new_drawing_option;
    if ($) {
      let new_name = $data.prompt_drawing_name();
      if (new_name === "") {
        return [model, $effect.none()];
      } else {
        let $1 = $list.key_find(model.drawings, new_name);
        if ($1 instanceof Ok) {
          return open_drawing(model, new_name, model.drawings);
        } else {
          let drawings = $data.upsert(model.drawings, new_name, blank_drawing);
          $data.save_library(drawings);
          return open_drawing(model, new_name, drawings);
        }
      }
    } else {
      return open_drawing(model, name, model.drawings);
    }
  } else {
    return [
      new Model(
        model.source,
        !model.code_open,
        model.output,
        model.shape_slider,
        model.speed,
        model.drawings,
        model.selected,
      ),
      $effect.none(),
    ];
  }
}

function view_controls(model) {
  return $html.div(
    listPrepend(
      $attr.attribute(
        "style",
        "position:absolute;top:12px;right:12px;z-index:6;padding:14px;background:#1a1a2eee;border:1px solid #4a4a8a;border-radius:8px;display:flex;flex-direction:column;gap:12px;min-width:210px;color:#e8d8b0;",
      ),
      $List$Empty$const,
    ),
    listPrepend(
      $html.div(
        $List$Empty$const,
        listPrepend(
          $html.label(
            $List$Empty$const,
            listPrepend(
              $html.text("Shape: " + $int.to_string(model.shape_slider)),
              $List$Empty$const,
            ),
          ),
          listPrepend(
            $html.input(
              listPrepend(
                $attr.attribute("type", "range"),
                listPrepend(
                  $attr.attribute("min", "0"),
                  listPrepend(
                    $attr.attribute("max", "100"),
                    listPrepend(
                      $attr.attribute("step", "1"),
                      listPrepend(
                        $attr.value($int.to_string(model.shape_slider)),
                        listPrepend(
                          $attr.attribute("data-test-id", "shape-slider"),
                          listPrepend(
                            $attr.attribute(
                              "style",
                              "display:block;width:100%;margin-top:6px;",
                            ),
                            listPrepend(
                              $event.on_input(
                                (var0) => { return new SetShapeSlider(var0); },
                              ),
                              $List$Empty$const,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
            $List$Empty$const,
          ),
        ),
      ),
      listPrepend(
        $html.div(
          $List$Empty$const,
          listPrepend(
            $html.label(
              $List$Empty$const,
              listPrepend(
                $html.text(("Speed: " + $float.to_string(model.speed)) + "x"),
                $List$Empty$const,
              ),
            ),
            listPrepend(
              $html.input(
                listPrepend(
                  $attr.attribute("type", "range"),
                  listPrepend(
                    $attr.attribute("min", "-3"),
                    listPrepend(
                      $attr.attribute("max", "3"),
                      listPrepend(
                        $attr.attribute("step", "0.25"),
                        listPrepend(
                          $attr.value($float.to_string(model.speed)),
                          listPrepend(
                            $attr.attribute("data-test-id", "speed-slider"),
                            listPrepend(
                              $attr.attribute(
                                "style",
                                "display:block;width:100%;margin-top:6px;",
                              ),
                              listPrepend(
                                $event.on_input(
                                  (var0) => { return new SetSpeed(var0); },
                                ),
                                listPrepend(
                                  $event.on_change(
                                    (var0) => { return new SetSpeed(var0); },
                                  ),
                                  $List$Empty$const,
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
              $List$Empty$const,
            ),
          ),
        ),
        $List$Empty$const,
      ),
    ),
  );
}

function view_reveal_code(model) {
  let $ = model.code_open;
  if ($) {
    return $element.none();
  } else {
    return $html.button(
      listPrepend(
        $attr.class$("icon-btn reveal-code"),
        listPrepend(
          $attr.attribute("title", "Show code"),
          listPrepend($event.on_click(Msg$ToggleCode$const), $List$Empty$const),
        ),
      ),
      listPrepend($html.text("⟩"), $List$Empty$const),
    );
  }
}

function view_anim(model) {
  return $html.div(
    listPrepend($attr.class$("canvas-area"), $List$Empty$const),
    listPrepend(
      view_reveal_code(model),
      listPrepend(
        $html.canvas(
          listPrepend(
            $attr.id("animation-canvas"),
            listPrepend($attr.class$("canvas"), $List$Empty$const),
          ),
        ),
        listPrepend(
          view_controls(model),
          listPrepend(
            (() => {
              let $ = model.output;
              if ($ === "") {
                return $element.none();
              } else {
                let message = $;
                return $html.pre(
                  listPrepend(
                    $attr.class$("output"),
                    listPrepend(
                      $attr.attribute(
                        "style",
                        "position:absolute;bottom:16px;left:16px;right:16px;z-index:5;max-height:35%;overflow:auto;padding:12px;background:#2a1520;color:#ff9999;border:1px solid #aa4444;border-radius:6px;",
                      ),
                      $List$Empty$const,
                    ),
                  ),
                  listPrepend($html.text(message), $List$Empty$const),
                );
              }
            })(),
            $List$Empty$const,
          ),
        ),
      ),
    ),
  );
}

function view_library(model) {
  return $html.div(
    listPrepend(
      $attr.attribute(
        "style",
        "padding:10px 14px;background:#1a1a3e;border-bottom:1px solid #3a3a5e;",
      ),
      $List$Empty$const,
    ),
    listPrepend(
      $html.label(
        $List$Empty$const,
        listPrepend($html.text("Drawing library "), $List$Empty$const),
      ),
      listPrepend(
        $html.select(
          listPrepend(
            $attr.attribute("data-test-id", "drawing-select"),
            listPrepend(
              $attr.value(model.selected),
              listPrepend(
                $attr.attribute(
                  "style",
                  "width:100%;margin-top:6px;background:#292947;color:#e8d8b0;border:1px solid #4a4a8a;padding:8px;border-radius:4px;",
                ),
                listPrepend(
                  $event.on_change(
                    (var0) => { return new SelectDrawing(var0); },
                  ),
                  $List$Empty$const,
                ),
              ),
            ),
          ),
          (() => {
            let _pipe = $list.map(
              model.drawings,
              (drawing) => {
                let name = drawing[0];
                return $html.option(
                  listPrepend(
                    $attr.value(name),
                    listPrepend(
                      $attr.selected(name === model.selected),
                      $List$Empty$const,
                    ),
                  ),
                  name,
                );
              },
            );
            return $list.append(
              _pipe,
              listPrepend(
                $html.option(
                  listPrepend(
                    $attr.value(new_drawing_option),
                    $List$Empty$const,
                  ),
                  "+ New drawing...",
                ),
                $List$Empty$const,
              ),
            );
          })(),
        ),
        $List$Empty$const,
      ),
    ),
  );
}

export function view(model) {
  let _block;
  let $ = model.code_open;
  if ($) {
    _block = "app";
  } else {
    _block = "app code-hidden";
  }
  let app_class = _block;
  return $html.div(
    listPrepend($attr.class$(app_class), $List$Empty$const),
    listPrepend(
      $html.div(
        listPrepend($attr.class$("code-col"), $List$Empty$const),
        listPrepend(
          $html.div(
            listPrepend(
              $attr.attribute(
                "style",
                "display:flex;flex-direction:column;flex:1;min-height:0;",
              ),
              $List$Empty$const,
            ),
            listPrepend(
              view_library(model),
              listPrepend(
                $editor.view_panel(Msg$ToggleCode$const),
                $List$Empty$const,
              ),
            ),
          ),
          $List$Empty$const,
        ),
      ),
      listPrepend(view_anim(model), $List$Empty$const),
    ),
  );
}

export function main() {
  let app = $lustre.application(init, update, view);
  let $ = $lustre.start(app, "#app", undefined);
  if (!($ instanceof Ok)) {
    throw makeError(
      "let_assert",
      FILEPATH,
      "app",
      382,
      "main",
      "Pattern match failed, no pattern matched the value.",
      {
        value: $,
        start: 9360,
        end: 9409,
        pattern_start: 9371,
        pattern_end: 9376
      }
    )
  }
  return undefined;
}
