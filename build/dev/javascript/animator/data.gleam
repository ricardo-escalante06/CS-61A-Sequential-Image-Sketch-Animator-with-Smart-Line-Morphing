//// Save and restore a named library of drawings in browser localStorage.

import examples
import gleam/dynamic/decode
import gleam/json
import gleam/list

@external(javascript, "./data_ffi.mjs", "storageGet")
pub fn storage_get(key: String) -> Result(String, Nil)

@external(javascript, "./data_ffi.mjs", "storageSet")
pub fn storage_set(key: String, value: String) -> Nil

@external(javascript, "./data_ffi.mjs", "promptDrawingName")
pub fn prompt_drawing_name() -> String

const library_key = "animator:drawing-library"

const selected_key = "animator:selected-drawing"

pub fn load_library() -> List(#(String, String)) {
  case storage_get(library_key) {
    Ok(text) ->
      case json.parse(text, decode.list(drawing_decoder())) {
        Ok(drawings) ->
          case drawings {
            [] -> examples.all
            _ -> drawings
          }

        Error(_) -> examples.all
      }

    Error(_) -> examples.all
  }
}

fn drawing_decoder() -> decode.Decoder(#(String, String)) {
  use name <- decode.field("name", decode.string)
  use source <- decode.field("source", decode.string)
  decode.success(#(name, source))
}

pub fn save_library(drawings: List(#(String, String))) -> Nil {
  let contents =
    json.array(drawings, fn(drawing) {
      let #(name, source) = drawing

      json.object([
        #("name", json.string(name)),
        #("source", json.string(source)),
      ])
    })

  storage_set(library_key, json.to_string(contents))
}

pub fn load_selected(drawings: List(#(String, String))) -> String {
  case storage_get(selected_key) {
    Ok(name) ->
      case list.key_find(drawings, name) {
        Ok(_) -> name
        Error(_) -> first_name(drawings)
      }

    Error(_) -> first_name(drawings)
  }
}

fn first_name(drawings: List(#(String, String))) -> String {
  case drawings {
    [#(name, _), ..] -> name
    [] -> ""
  }
}

pub fn save_selected(name: String) -> Nil {
  storage_set(selected_key, name)
}

pub fn source_for(drawings: List(#(String, String)), name: String) -> String {
  case list.key_find(drawings, name) {
    Ok(source) -> source
    Error(_) -> ""
  }
}

pub fn upsert(
  drawings: List(#(String, String)),
  name: String,
  source: String,
) -> List(#(String, String)) {
  case list.key_find(drawings, name) {
    Ok(_) ->
      list.map(drawings, fn(entry) {
        let #(old_name, old_source) = entry

        case old_name == name {
          True -> #(name, source)
          False -> #(old_name, old_source)
        }
      })

    Error(_) -> list.append(drawings, [#(name, source)])
  }
}
