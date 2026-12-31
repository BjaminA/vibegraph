extends Node
## Runs the harbour for one night.

const Harbour := preload("res://scenes/harbour.tscn")


func _ready() -> void:
	add_child(Harbour.instantiate())
	get_tree().quit(0)
