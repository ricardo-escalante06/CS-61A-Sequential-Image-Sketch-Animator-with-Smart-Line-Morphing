//// Animator -- Phase 2: animation, controls, and persistent drawing library.

import builtins
import data
import drawing
import editor
import errors
import gleam/float
import gleam/int
import gleam/list
import gleam/result
import lustre
import lustre/attribute as attr
import lustre/effect.{type Effect}
import lustre/element.{type Element}
import lustre/element/html
import lustre/event
import parser
import render
import shape.{type Path}

pub const public_url = ""

pub const include_app_in_gallery = False

pub const video_url = ""

pub const include_video_in_gallery = False

const new_drawing_option = "__create_new_drawing__"

const blank_drawing = "fn draw(shape_slider: Int) -> List(Path) {\n  []\n}\n"

pub type Model {
  Model(
    source: String,
    code_open: Bool,
    output: String,
    shape_slider: Int,
    speed: Float,
    drawings: List(#(String, String)),
    selected: String,
  )
}

pub type Msg {
  SetCodeFor(String, String)
  SetShapeSlider(String)
  SetSpeed(String)
  SelectDrawing(String)
  ToggleCode
}

pub fn init(_flags: Nil) -> #(Model, Effect(Msg)) {
  let drawings = data.load_library()
  let selected = data.load_selected(drawings)
  let source = data.source_for(drawings, selected)

  let #(initial_output, initial_action) = animate(source, 10, 1.0)

  #(
    Model(
      source: source,
      code_open: True,
      output: initial_output,
      shape_slider: 10,
      speed: 1.0,
      drawings: drawings,
      selected: selected,
    ),
    effect.batch([
      editor.mount(source, fn(text) { SetCodeFor(selected, text) }),
      initial_action,
    ]),
  )
}

fn run_source(shape_slider: Int, source: String) -> Result(List(Path), String) {
  case parser.parse_program(source, builtins.global_frame()) {
    Error(msg) -> Error(msg)
    Ok(program) ->
      drawing.try_draw(shape_slider, program)
      |> result.map_error(errors.error_message)
  }
}

fn animate(
  source: String,
  shape_slider: Int,
  speed: Float,
) -> #(String, Effect(Msg)) {
  case run_source(shape_slider, source) {
    Ok(paths) -> {
      let rendered_paths =
        list.map(paths, fn(path) { render.render_path(path, "#89ddff") })

      #(
        "",
        effect.from(fn(_dispatch) {
          render.set_drawing(rendered_paths)
          render.reset_clock()
          render.set_speed(speed)
        }),
      )
    }

    Error(message) -> #(
      message,
      effect.from(fn(_dispatch) {
        render.set_drawing([])
        render.reset_clock()
        render.set_speed(speed)
      }),
    )
  }
}

pub fn update(model: Model, msg: Msg) -> #(Model, Effect(Msg)) {
  case msg {
    ToggleCode -> #(Model(..model, code_open: !model.code_open), effect.none())

    SetCodeFor(name, text) ->
      case name == model.selected {
        False -> #(model, effect.none())

        True -> {
          let drawings = data.upsert(model.drawings, name, text)
          data.save_library(drawings)

          let #(output, action) = animate(text, model.shape_slider, model.speed)

          #(
            Model(..model, source: text, drawings: drawings, output: output),
            action,
          )
        }
      }

    SetShapeSlider(text) ->
      case int.parse(text) {
        Ok(value) -> {
          let #(output, action) = animate(model.source, value, model.speed)

          #(Model(..model, shape_slider: value, output: output), action)
        }

        Error(_) -> #(model, effect.none())
      }

    SetSpeed(text) -> {
      let parsed = case float.parse(text) {
        Ok(value) -> Ok(value)
        Error(_) ->
          case int.parse(text) {
            Ok(value) -> Ok(int.to_float(value))
            Error(_) -> Error(Nil)
          }
      }

      case parsed {
        Ok(value) -> #(
          Model(..model, speed: value),
          effect.from(fn(_dispatch) { render.set_speed(value) }),
        )

        Error(_) -> #(model, effect.none())
      }
    }

    SelectDrawing(name) ->
      case name == new_drawing_option {
        True -> {
          let new_name = data.prompt_drawing_name()

          case new_name {
            "" -> #(model, effect.none())

            _ ->
              case list.key_find(model.drawings, new_name) {
                Ok(_) -> open_drawing(model, new_name, model.drawings)

                Error(_) -> {
                  let drawings =
                    data.upsert(model.drawings, new_name, blank_drawing)

                  data.save_library(drawings)
                  open_drawing(model, new_name, drawings)
                }
              }
          }
        }

        False -> open_drawing(model, name, model.drawings)
      }
  }
}

fn open_drawing(
  model: Model,
  name: String,
  drawings: List(#(String, String)),
) -> #(Model, Effect(Msg)) {
  let source = data.source_for(drawings, name)
  data.save_selected(name)

  let #(output, action) = animate(source, model.shape_slider, model.speed)

  #(
    Model(
      ..model,
      selected: name,
      source: source,
      drawings: drawings,
      output: output,
    ),
    effect.batch([
      editor.mount(source, fn(text) { SetCodeFor(name, text) }),
      action,
    ]),
  )
}

pub fn view(model: Model) -> Element(Msg) {
  let app_class = case model.code_open {
    True -> "app"
    False -> "app code-hidden"
  }

  html.div([attr.class(app_class)], [
    html.div([attr.class("code-col")], [
      html.div(
        [
          attr.attribute(
            "style",
            "display:flex;flex-direction:column;flex:1;min-height:0;",
          ),
        ],
        [
          view_library(model),
          editor.view_panel(ToggleCode),
        ],
      ),
    ]),
    view_anim(model),
  ])
}

fn view_library(model: Model) -> Element(Msg) {
  html.div(
    [
      attr.attribute(
        "style",
        "padding:10px 14px;background:#1a1a3e;border-bottom:1px solid #3a3a5e;",
      ),
    ],
    [
      html.label([], [html.text("Drawing library ")]),

      html.select(
        [
          attr.attribute("data-test-id", "drawing-select"),
          attr.value(model.selected),
          attr.attribute(
            "style",
            "width:100%;margin-top:6px;background:#292947;color:#e8d8b0;border:1px solid #4a4a8a;padding:8px;border-radius:4px;",
          ),
          event.on_change(SelectDrawing),
        ],
        list.map(model.drawings, fn(drawing) {
          let #(name, _) = drawing

          html.option(
            [
              attr.value(name),
              attr.selected(name == model.selected),
            ],
            name,
          )
        })
          |> list.append([
            html.option([attr.value(new_drawing_option)], "+ New drawing..."),
          ]),
      ),
    ],
  )
}

fn view_anim(model: Model) -> Element(Msg) {
  html.div([attr.class("canvas-area")], [
    view_reveal_code(model),

    html.canvas([
      attr.id("animation-canvas"),
      attr.class("canvas"),
    ]),

    view_controls(model),

    case model.output {
      "" -> element.none()

      message ->
        html.pre(
          [
            attr.class("output"),
            attr.attribute(
              "style",
              "position:absolute;bottom:16px;left:16px;right:16px;z-index:5;max-height:35%;overflow:auto;padding:12px;background:#2a1520;color:#ff9999;border:1px solid #aa4444;border-radius:6px;",
            ),
          ],
          [html.text(message)],
        )
    },
  ])
}

fn view_controls(model: Model) -> Element(Msg) {
  html.div(
    [
      attr.attribute(
        "style",
        "position:absolute;top:12px;right:12px;z-index:6;padding:14px;background:#1a1a2eee;border:1px solid #4a4a8a;border-radius:8px;display:flex;flex-direction:column;gap:12px;min-width:210px;color:#e8d8b0;",
      ),
    ],
    [
      html.div([], [
        html.label([], [
          html.text("Shape: " <> int.to_string(model.shape_slider)),
        ]),

        html.input([
          attr.attribute("type", "range"),
          attr.attribute("min", "0"),
          attr.attribute("max", "100"),
          attr.attribute("step", "1"),
          attr.value(int.to_string(model.shape_slider)),
          attr.attribute("data-test-id", "shape-slider"),
          attr.attribute("style", "display:block;width:100%;margin-top:6px;"),
          event.on_input(SetShapeSlider),
        ]),
      ]),

      html.div([], [
        html.label([], [
          html.text("Speed: " <> float.to_string(model.speed) <> "x"),
        ]),

        html.input([
          attr.attribute("type", "range"),
          attr.attribute("min", "-3"),
          attr.attribute("max", "3"),
          attr.attribute("step", "0.25"),
          attr.value(float.to_string(model.speed)),
          attr.attribute("data-test-id", "speed-slider"),
          attr.attribute("style", "display:block;width:100%;margin-top:6px;"),
          event.on_input(SetSpeed),
          event.on_change(SetSpeed),
        ]),
      ]),
    ],
  )
}

fn view_reveal_code(model: Model) -> Element(Msg) {
  case model.code_open {
    True -> element.none()

    False ->
      html.button(
        [
          attr.class("icon-btn reveal-code"),
          attr.attribute("title", "Show code"),
          event.on_click(ToggleCode),
        ],
        [html.text("⟩")],
      )
  }
}

pub fn main() -> Nil {
  let app = lustre.application(init, update, view)
  let assert Ok(_) = lustre.start(app, "#app", Nil)
  Nil
}
