"""Prompt presets (#71): what Claude is told to do, for each of the three
features this milestone names -- rewrite's five variants, ask, and
summarise -- kept in one place, in code, so the instructions behind the
wire contract are reviewable and testable on their own, not buried inside a
request handler.
"""

from app.schemas.ai import Instruction

# rewrite.py composes the chosen template with the selection, its
# neighbouring paragraphs and the document's outline (see
# rewrite.compose_user_text); `tone` is woven in only for the "tone" preset.
REWRITE_INSTRUCTIONS: dict[Instruction, str] = {
    "shorter": "Rewrite the passage to be noticeably shorter while keeping its meaning.",
    "longer": "Rewrite the passage with more detail while keeping its meaning and voice.",
    "clearer": "Rewrite the passage to be clearer and easier to read.",
    "fix_grammar": "Fix spelling and grammar in the passage without changing its meaning or voice.",
    "tone": "Rewrite the passage in a {tone} tone, keeping its meaning.",
    "custom": "Rewrite the passage to read better, keeping its meaning.",
}


def rewrite_system_prompt(instruction: Instruction, tone: str | None, detail: str | None = None) -> str:
    if instruction == "tone":
        body = REWRITE_INSTRUCTIONS["tone"].format(tone=tone)
    elif instruction == "custom" and detail:
        body = f"Rewrite the passage as follows: {detail}"
    else:
        body = REWRITE_INSTRUCTIONS[instruction]
    return (
        "You are rewriting a passage from a document in the Folium editor. "
        + body
        + " Reply with only the rewritten passage: no preamble, no quotation marks, no explanation."
    )


ASK_SYSTEM_PROMPT = (
    "You are answering a question about a document in the Folium editor, grounded only in the "
    "document text provided below. If the answer is not in the document, say so plainly rather "
    "than guessing or using outside knowledge."
)

SUMMARISE_SYSTEM_PROMPT = (
    "You are summarising a document in the Folium editor. Write a concise summary of the document "
    "text provided below, covering its main points in your own words."
)
