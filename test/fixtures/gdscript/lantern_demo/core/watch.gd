class_name Watch
extends Node
## Keeps an eye on the lamps. Every call here is through a value whose type the
## source writes, or through a signal.

signal bell_rung(times)

var spare: Lamp
var racks := {}
var row: Array[SignalLamp] = []


## A typed parameter.
func check(lamp: Lamp) -> bool:
	return lamp.light()


## The call is on `lamp`, not on `not lamp`.
func dark(lamp: Lamp) -> bool:
	return not lamp.light()


## Through a type, `cost` still has two answers.
func price_of(lamp: Lamp) -> int:
	return lamp.cost()


## `:=` takes the type the function says it returns.
func fresh() -> bool:
	var lamp := Lamp.make(2)
	return lamp.light()


## A typed member, and a member of a member.
func use_spare() -> void:
	spare.burn()
	self.spare.burn()


## An element of a typed array, by index and by loop.
func flash_all() -> void:
	row[0].flash()
	for lamp in row:
		lamp.flash()


## The dictionary's values have no written type.
func from_rack(name: String) -> void:
	racks[name].burn()


func _ready() -> void:
	bell_rung.connect(on_bell)
	bell_rung.connect(on_named_bell.bind("noon"))
	Weather.wind_changed.connect(spare.light)
	var later := on_bell
	bell_rung.connect(later)
	await settle()


func settle() -> void:
	await get_tree().process_frame


func on_bell(times: int) -> void:
	print(times)


func on_named_bell(times: int, name: String) -> void:
	print(name, times)
