"""Check this planning repository's JSON contracts using Python stdlib only.

This is a bounded validator for the JSON Schema keywords used by the examples,
not a general JSON Schema/OpenAPI conformance engine or a CAD test suite.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import re
import sys
from urllib.parse import unquote


ROOT = Path(__file__).resolve().parents[1]
DOCUMENTS: dict[Path, object] = {}


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"Duplicate JSON key: {key}")
        result[key] = value
    return result


def reject_constant(value):
    raise ValueError(f"Non-finite JSON constant: {value}")


def read_json(path):
    path = path.resolve()
    if path not in DOCUMENTS:
        DOCUMENTS[path] = json.loads(
            path.read_text(encoding="utf-8"),
            object_pairs_hook=unique_object,
            parse_constant=reject_constant,
        )
    return DOCUMENTS[path]


def resolve_ref(reference, source):
    filename, _, fragment = reference.partition("#")
    if "://" in filename:
        raise ValueError(f"Unexpected network $ref: {reference}")
    target_file = (source.parent / unquote(filename)).resolve() if filename else source
    if not target_file.is_relative_to(ROOT):
        raise ValueError(f"Reference leaves repository: {reference}")
    value = read_json(target_file)
    if fragment:
        if not fragment.startswith("/"):
            raise ValueError(f"Unsupported JSON pointer: {reference}")
        for component in fragment[1:].split("/"):
            key = unquote(component).replace("~1", "/").replace("~0", "~")
            value = value[int(key)] if isinstance(value, list) else value[key]
    return value, target_file


def walk_references(value, source):
    if isinstance(value, dict):
        if "$ref" in value:
            resolve_ref(value["$ref"], source)
        for child in value.values():
            walk_references(child, source)
    elif isinstance(value, list):
        for child in value:
            walk_references(child, source)


def is_type(value, expected):
    types = {
        "null": lambda: value is None,
        "boolean": lambda: isinstance(value, bool),
        "integer": lambda: isinstance(value, int) and not isinstance(value, bool),
        "number": lambda: isinstance(value, (int, float)) and not isinstance(value, bool),
        "string": lambda: isinstance(value, str),
        "array": lambda: isinstance(value, list),
        "object": lambda: isinstance(value, dict),
    }
    return types[expected]()


def check_instance(value, schema, source, location="$", depth=0):
    if depth > 100:
        return [f"{location}: schema recursion limit"]
    if isinstance(schema, bool):
        return [] if schema else [f"{location}: forbidden value"]
    if "$ref" in schema:
        target, target_source = resolve_ref(schema["$ref"], source)
        return check_instance(value, target, target_source, location, depth + 1)
    errors = []
    expected = schema.get("type")
    if expected is not None:
        choices = [expected] if isinstance(expected, str) else expected
        if not any(is_type(value, choice) for choice in choices):
            return [f"{location}: expected {choices}"]
    if "const" in schema and value != schema["const"]:
        errors.append(f"{location}: const mismatch")
    if "enum" in schema and value not in schema["enum"]:
        errors.append(f"{location}: value outside enum")
    for key in ("anyOf", "oneOf"):
        if key in schema:
            matches = sum(
                not check_instance(value, candidate, source, location, depth + 1)
                for candidate in schema[key]
            )
            if matches < 1 or (key == "oneOf" and matches != 1):
                errors.append(f"{location}: {key} mismatch")
    for candidate in schema.get("allOf", []):
        errors.extend(check_instance(value, candidate, source, location, depth + 1))
    if "if" in schema:
        branch = "else" if check_instance(value, schema["if"], source, location, depth + 1) else "then"
        if branch in schema:
            errors.extend(check_instance(value, schema[branch], source, location, depth + 1))
    if isinstance(value, dict):
        for key in schema.get("required", []):
            if key not in value:
                errors.append(f"{location}: missing {key}")
        properties = schema.get("properties", {})
        for key, child in value.items():
            child_schema = properties.get(key, schema.get("additionalProperties", True))
            errors.extend(check_instance(child, child_schema, source, f"{location}.{key}", depth + 1))
    if isinstance(value, list):
        if len(value) < schema.get("minItems", 0) or len(value) > schema.get("maxItems", math.inf):
            errors.append(f"{location}: array length")
        for index, child in enumerate(value):
            errors.extend(check_instance(child, schema.get("items", True), source, f"{location}[{index}]", depth + 1))
    if isinstance(value, str):
        if len(value) < schema.get("minLength", 0) or len(value) > schema.get("maxLength", math.inf):
            errors.append(f"{location}: string length")
        if "pattern" in schema and re.search(schema["pattern"], value) is None:
            errors.append(f"{location}: pattern mismatch")
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if not math.isfinite(value):
            errors.append(f"{location}: non-finite number")
        if value < schema.get("minimum", -math.inf) or value > schema.get("maximum", math.inf):
            errors.append(f"{location}: numeric range")
        if "exclusiveMinimum" in schema and value <= schema["exclusiveMinimum"]:
            errors.append(f"{location}: exclusive minimum")
    return errors


def check_markdown_links():
    errors = []
    for path in ROOT.rglob("*.md"):
        text = path.read_text(encoding="utf-8")
        for target in re.findall(r"\]\(([^)]+)\)", text):
            if re.match(r"^[a-z]+://", target) or target.startswith("#"):
                continue
            target_path = target.split("#", 1)[0].strip("<>")
            if not (path.parent / target_path).exists():
                errors.append(f"{path.relative_to(ROOT)}: missing linked file {target_path}")
    return errors


def main():
    errors = []
    json_files = sorted([*ROOT.joinpath("contracts").glob("*.json"), *ROOT.joinpath("examples").glob("*.json")])
    for path in json_files:
        walk_references(read_json(path), path)
    api_path = ROOT / "contracts/openapi.json"
    api = read_json(api_path)
    if api.get("openapi") != "3.1.0" or api.get("x-implementation-status") != "planning-only":
        errors.append("OpenAPI version/planning status mismatch")
    operation_ids = set()
    operation_count = 0
    for path, methods in api["paths"].items():
        expected_params = set(re.findall(r"\{([^}]+)\}", path))
        for method, operation in methods.items():
            if method not in {"get", "post", "put", "patch", "delete", "head", "options"}:
                continue
            operation_count += 1
            operation_id = operation["operationId"]
            if operation_id in operation_ids:
                errors.append(f"Duplicate operationId {operation_id}")
            operation_ids.add(operation_id)
            actual_params = {item["name"] for item in operation.get("parameters", []) if item["in"] == "path" and item.get("required")}
            if expected_params != actual_params:
                errors.append(f"Path parameter mismatch: {method} {path}")
            if not any(key.startswith("2") for key in operation["responses"]):
                errors.append(f"No success response: {operation_id}")
    for example_name, schema_name in [("model.synthetic.json", "cad-model.schema.json"), ("fidelity.synthetic.json", "fidelity-report.schema.json")]:
        source = ROOT / "contracts" / schema_name
        errors.extend(check_instance(read_json(ROOT / "examples" / example_name), read_json(source), source))
    model = read_json(ROOT / "examples/model.synthetic.json")
    layers = {item["id"] for item in model["layers"]}
    entities = {item["id"] for item in model["entities"]}
    for entity in model["entities"]:
        if entity["declaredLayerId"] not in layers:
            errors.append("Synthetic entity references missing layer")
    for group in model["groups"]:
        if not set(group["memberEntityIds"]).issubset(entities):
            errors.append("Synthetic GROUP references missing entity")
    line = model["entities"][0]
    distance = math.dist(line["geometry"]["start"], line["geometry"]["end"])
    if not math.isclose(distance, line["metrics"]["length3d"]["value"], abs_tol=1e-9):
        errors.append("Synthetic LINE length inconsistent")
    errors.extend(check_markdown_links())
    if errors:
        print("Contract checks FAILED:", *errors, sep="\n- ")
        return 1
    print(f"PASS: {len(json_files)} JSON documents, local $refs, {operation_count} API operations, examples and Markdown file links.")
    print("Scope: structural draft checks only; no DWG conversion, runtime API or interoperability validated.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, KeyError, IndexError, OSError) as error:
        print(f"Contract checks FAILED: {error}")
        sys.exit(1)
