# Explain demo: architecture

## Goal

The demo labels incoming records so that a reviewer sees only the ones a person must decide.

## Who decides what

| Decision | Who |
|---|---|
| A record's label | the model, bound to the verdict schema |
| A disputed label | a person, in the review queue |

## Where it runs

The classifier runs in GitHub Actions every 15 minutes. The edge worker runs on Cloudflare.
