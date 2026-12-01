class Gizmo:
    def __init__(self, size):
        self.size = size

    def grow(self):
        return Gizmo(self.size + 1)


def make(size):
    return Gizmo(size)
