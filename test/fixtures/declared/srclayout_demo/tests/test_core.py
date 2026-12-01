import widget
from widget.core import Gizmo


def test_make():
    assert widget.make(2).size == 2


def test_gizmo():
    assert Gizmo(3).grow().size == 4
