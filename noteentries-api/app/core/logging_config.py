import json
import logging


# Standard LogRecord fields we don't want to repeat in the JSON output
_BUILTIN_ATTRS = {
    "args", "created", "exc_info", "exc_text", "filename", "funcName",
    "id", "levelname", "levelno", "lineno", "module", "msecs", "message",
    "msg", "name", "pathname", "process", "processName", "relativeCreated",
    "stack_info", "thread", "threadName", "taskName",
}


class JsonFormatter(logging.Formatter):
    """Formats log records as single-line JSON — machine-readable in prod."""

    def format(self, record: logging.LogRecord) -> str:
        record.message = record.getMessage()
        obj: dict = {
            "time": self.formatTime(record, self.datefmt),
            "level": record.levelname,
            "logger": record.name,
            "message": record.message,
        }
        # Append any extra fields passed via logger.info(..., extra={...})
        for key, value in record.__dict__.items():
            if key not in _BUILTIN_ATTRS:
                obj[key] = value
        if record.exc_info:
            obj["exc_info"] = self.formatException(record.exc_info)
        return json.dumps(obj, default=str)


def configure_logging(env: str, log_level: str) -> None:
    level = getattr(logging, log_level.upper(), logging.INFO)
    handler = logging.StreamHandler()

    if env == "prod":
        handler.setFormatter(JsonFormatter())
    else:
        handler.setFormatter(
            logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s")
        )

    logging.basicConfig(level=level, handlers=[handler], force=True)
