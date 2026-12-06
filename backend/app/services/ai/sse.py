"""One Server-Sent Event frame, in the exact shape the Frontend Specification's
own wire contract (§3.1) shows: an `event:` line naming it, a `data:` line of
JSON, then a blank line. Shared by every AI endpoint that streams -- just
`rewrite` for now (#70); #71's summarise and ask reuse it rather than growing
their own copy.
"""

import json
from typing import Any


def sse_event(name: str, data: dict[str, Any]) -> bytes:
    return f"event: {name}\ndata: {json.dumps(data)}\n\n".encode()
