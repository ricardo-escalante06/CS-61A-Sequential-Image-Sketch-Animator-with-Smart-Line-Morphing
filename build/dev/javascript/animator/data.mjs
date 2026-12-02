//# sourceMappingURL=data.mjs.map
import * as $json from "../gleam_json/gleam/json.mjs";
import * as $decode from "../gleam_stdlib/gleam/dynamic/decode.mjs";
import * as $list from "../gleam_stdlib/gleam/list.mjs";
import {
  storageGet as storage_get,
  storageSet as storage_set,
  promptDrawingName as prompt_drawing_name,
} from "./data_ffi.mjs";
import * as $examples from "./examples.mjs";
import {
  Ok,
  Empty as $Empty,
  List$Empty$const as $List$Empty$const,
  prepend as listPrepend,
} from "./gleam.mjs";

export { prompt_drawing_name, storage_get, storage_set };

const library_key = "animator:drawing-library";

const selected_key = "animator:selected-drawing";

function drawing_decoder() {
  return $decode.field(
    "name",
    $decode.string,
    (name) => {
      return $decode.field(
        "source",
        $decode.string,
        (source) => { return $decode.success([name, source]); },
      );
    },
  );
}

export function load_library() {
  let $ = storage_get(library_key);
  if ($ instanceof Ok) {
    let text = $[0];
    let $1 = $json.parse(text, $decode.list(drawing_decoder()));
    if ($1 instanceof Ok) {
      let drawings = $1[0];
      if (drawings instanceof $Empty) {
        return $examples.all;
      } else {
        return drawings;
      }
    } else {
      return $examples.all;
    }
  } else {
    return $examples.all;
  }
}

export function save_library(drawings) {
  let contents = $json.array(
    drawings,
    (drawing) => {
      let name = drawing[0];
      let source = drawing[1];
      return $json.object(
        listPrepend(
          ["name", $json.string(name)],
          listPrepend(["source", $json.string(source)], $List$Empty$const),
        ),
      );
    },
  );
  return storage_set(library_key, $json.to_string(contents));
}

function first_name(drawings) {
  if (drawings instanceof $Empty) {
    return "";
  } else {
    let name = drawings.head[0];
    return name;
  }
}

export function load_selected(drawings) {
  let $ = storage_get(selected_key);
  if ($ instanceof Ok) {
    let name = $[0];
    let $1 = $list.key_find(drawings, name);
    if ($1 instanceof Ok) {
      return name;
    } else {
      return first_name(drawings);
    }
  } else {
    return first_name(drawings);
  }
}

export function save_selected(name) {
  return storage_set(selected_key, name);
}

export function source_for(drawings, name) {
  let $ = $list.key_find(drawings, name);
  if ($ instanceof Ok) {
    let source = $[0];
    return source;
  } else {
    return "";
  }
}

export function upsert(drawings, name, source) {
  let $ = $list.key_find(drawings, name);
  if ($ instanceof Ok) {
    return $list.map(
      drawings,
      (entry) => {
        let old_name = entry[0];
        let old_source = entry[1];
        let $1 = old_name === name;
        if ($1) {
          return [name, source];
        } else {
          return [old_name, old_source];
        }
      },
    );
  } else {
    return $list.append(
      drawings,
      listPrepend([name, source], $List$Empty$const),
    );
  }
}
