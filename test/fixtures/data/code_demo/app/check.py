"""A small schema check."""
import json


def validate(instance, schema_path):
    schema = json.loads(schema_path.read_text())
    return [k for k in schema.get("required", []) if k not in instance]


class Validator:
    def validate(self, instance, schema_path):
        return validate(instance, schema_path)
