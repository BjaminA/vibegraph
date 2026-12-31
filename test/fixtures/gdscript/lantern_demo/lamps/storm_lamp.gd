extends "res://lamps/lamp.gd"
## Extends by PATH, and overrides `cost`.


func cost() -> int:
	return 2


func shutter() -> void:
	burn()
	bolt()


func bolt() -> void:
	pass
