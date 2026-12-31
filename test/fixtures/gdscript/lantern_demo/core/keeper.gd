extends Node2D
## Tends the lamps. Attached to the harbour scene.

const StormLamp := preload("res://lamps/storm_lamp.gd")

var lamps := []


func _ready() -> void:
	lamps.append(StormLamp.new())
	if Weather.is_calm():
		tend(lamps[0])


## `lamp` has no type, so what `lamp.light()` reaches is not written anywhere.
func tend(lamp) -> void:
	lamp.light()
	print(cost_of("oil"))


func cost_of(name: String) -> int:
	var tables := load("res://core/tables.gd")
	return tables.price(name)


## `node` is typed as an engine class, and a script here defines `shutter`.
func close(node: Node) -> void:
	node.shutter()
