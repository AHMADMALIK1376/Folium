"""The one place this service talks to Claude.

`open_stream` is a thin pass-through to the Anthropic SDK's own
`messages.stream(...)`, not a wrapper class: the SDK's stream object already
has the shape callers need (an async-iterable `text_stream`, and
`get_final_message()` for usage once it is exhausted), and a parallel shape
here would just be one more thing to keep in sync with the SDK.

Split out as its own module-level function, exactly as collab.py's `_mint`
is, purely so tests can replace precisely the network boundary -- with a
fake async context manager -- and assert everything around it without a real
key or a real call.
"""

from typing import Protocol

import anthropic

from app.config import settings


class RewriteStream(Protocol):
    """What `open_stream`'s caller relies on: the slice of the SDK's own
    `MessageStream` this service actually uses. A Protocol, not the SDK's
    concrete class, so a test double only has to look like this, not be one.
    """

    @property
    def text_stream(self): ...  # AsyncIterator[str]

    async def get_final_message(self) -> anthropic.types.Message: ...


def open_stream(*, system: str, user_text: str) -> anthropic.AsyncMessageStreamManager:
    """`async with open_stream(...) as stream:` starts one call to Claude.

    Callers read `settings.ai_available` (or, inside a request, the kill
    switch check in rewrite.py) before ever reaching here -- this function
    does not check it itself, so a caller that skips that check gets a real
    API error with a blank key rather than a silent no-op.
    """
    client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key.get_secret_value())
    return client.messages.stream(
        model=settings.ai_model,
        max_tokens=1024,
        system=system,
        messages=[{"role": "user", "content": user_text}],
    )
