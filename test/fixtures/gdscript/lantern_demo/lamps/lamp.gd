class_name Lamp
extends RefCounted
## A lamp with oil in it.

enum State { DARK, LIT }

var oil := 3
var state := State.DARK


func light() -> bool:
	if oil == 0:
		return false
	burn()
	state = State.LIT
	return true


func burn() -> void:
	oil -= cost()


## How much oil one lighting takes. The storm lamp has its own answer.
func cost() -> int:
	return 1


static func make(oil_in: int) -> Lamp:
	var lamp := Lamp.new()
	lamp.oil = oil_in
	return lamp
