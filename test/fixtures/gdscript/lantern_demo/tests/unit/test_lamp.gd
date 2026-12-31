extends RefCounted


func test_a_full_lamp_lights():
	assert(Lamp.make(3) != null)
	assert(SignalLamp.new().flash())


func test_prices():
	var tables := preload("res://core/tables.gd")
	assert(tables.price("oil") == 4)
