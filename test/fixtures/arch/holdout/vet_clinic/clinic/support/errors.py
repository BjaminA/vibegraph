class ClinicError(Exception):
    status = 400


class NotFound(ClinicError):
    status = 404


class Conflict(ClinicError):
    status = 409


class NotAllowed(ClinicError):
    status = 403
