# Creation sources

How a Space resource reaches a model when the user asks for something new. One document for the
whole path: what the user selects, what the model receives, and who decides between the two.

## The rule

> Every node on the canvas is knowledge. Anything a user can select, they can create from.

There are four things a user creates: a **document**, an **image**, a **video**, an **audio**
reading. Everything else is a detail of how that happens. There is no separate "edit an image"
request: attaching pixels and asking for a change is the same request as asking for a new image.

Availability is a property of the **Action and the file type**, never of an asynchronous background
job. "This image has not been analyzed yet" is a reason to prepare during the Run, not a reason to
disable a menu entry.

## Three forms a source can take

A selected node enters a model in one of three forms. The form is chosen by capability negotiation,
not by the UI:

| Form            | What travels                                    | When it is chosen                                  |
| --------------- | ----------------------------------------------- | -------------------------------------------------- |
| **Original**    | the actual bytes (rendered PNG, document file)  | the target accepts binary input of that media type |
| **Text**        | extracted or indexed text, retrieved when large | the source is textual, or the target is text-only  |
| **Description** | cached visual/media analysis                    | fallback only: the target cannot read the original |

Preference order is Original → Text → Description. A description is a lossy substitute for pixels
the model could have seen; it is never preferred over the original, and it is never a precondition.

### Why this order matters

Sending an image through its own description costs an extra model call, waits for a background job,
and loses everything the description did not mention. Sending the pixels costs nothing extra and
preserves identity, composition, palette and text in the image — which is the whole point of
"make me a variant of these".

## Pinning a selection

Each selected resource is pinned to the revision the user is looking at, on the basis that made it
readable:

| Basis       | Pinned value        | Used for                                          |
| ----------- | ------------------- | ------------------------------------------------- |
| `asset`     | the file's bytes    | images, which are readable as pixels on their own |
| `knowledge` | the indexed content | text, documents, websites, transcripts            |

The basis is decided once, where the selection is resolved, and then travels with the input through
the Run and into the derivation record. No handler assumes a basis of its own, which is what used to
make an unanalyzed image look unusable.

## Capability negotiation

What a model accepts is a published fact, not an adapter's opinion. `ai::models::spec` keeps one
catalog of them, read from each vendor's own API documentation, and the shared layer refuses a
request the catalogued model cannot answer before anything is uploaded or rendered.

A spec answers three questions per model, for image and for video separately:

| Question                     | Carried by                                                                         |
| ---------------------------- | ---------------------------------------------------------------------------------- |
| What can it do?              | `ModelSpec.capabilities`, `ImageModelSpec.inputModes`, `VideoModelSpec.inputModes` |
| How much does it take?       | `maxReferenceImages`, `maxBytesPerImage`, `durationsSeconds`                       |
| Which frames does it honour? | `aspectRatios`; empty when the API takes the frame from the picture it is given    |

Input modes are the vocabulary a request is checked against. An image request's mode follows from
how many pictures it carries — none is `text-to-image`, one is `image-to-image`, several is
`multi-reference` — and a spec derives its modes from its own reference budget, so it can never
promise a mode its limits refuse. A video request names its mode outright, because `image-to-video`,
`first-last-frame` and `reference-images` are different API requests that happen to carry the same
kind of bytes: a first frame and a last frame travel in fields of their own and never as the first
two entries of an unlabelled list.

The catalog is the authority for the models it lists. A model it does not list is served by its
provider's API shape, and `ModelSpecProvenance` says which of the two answered, so the product can
show an unverified spec as unverified instead of implying a check nobody ran. Tests hold the catalog
and the adapters to each other: a provider descriptor that advertises image or video generation has
an adapter that executes it, and a catalogued model that reads a reference reaches an adapter with a
shape for one.

A model whose spec has no image entry is a text-only model for image work: its sources fall back to
Text, and the creation entry stays available.

### Transport: one delivery rule, declared per adapter

An adapter declares the media forms its API takes, most preferred first
(`ImageGenerationCapability::reference_forms`, `VideoGenerationCapability::reference_forms`), and
`ai::providers::reference_delivery` resolves the first one it can actually produce: a public URL
when the user has configured object storage, otherwise inline base64 inside a 64 MiB request budget.
A provider that can only fetch a public URL says so, and a Run that cannot publish one fails with
that requirement named rather than sending pixels the API cannot read. Adapters never encode, upload
or downscale anything themselves, so there is one place a delivery decision is made.

### Transport: a file reference beats base64

Where a provider has a file API the pixels are uploaded and the request carries the reference —
Gemini `fileData`, Grok `file_id`, DashScope's uploaded URL. Inline base64 is used only where the
API offers nothing else (Doubao, OpenRouter, SiliconFlow, Kling), because it inflates the payload by
about a third. The choice belongs to the adapter, never to the calling feature.

## Preparing a source

Before bytes leave the process, every source goes through one shared preparation:

1. render the current pixels, applying the node's pending image edit
2. verify the content revision again, so a queued Run cannot send an image the user changed
3. check the media type against what the renderer accepts
4. downscale when a file exceeds the declared budget, rather than failing the Run
5. own the temporary file until the request completes

Rendering happens outside the write transaction: it is CPU work, and its correctness rests on the
content revision check, not on a database lock.

## What the user sees

Generation happens **in place, on the canvas** — the way Lovart, Figma and tldraw put a frame where
the result will stand instead of asking in a dialog. A generator is a frame sized to the output it
will produce (the aspect ratio of an image or video, a page for a document) with one composer
attached beneath it: the references, what you need in words, the few options that output actually
has and the executor. Those options are the chosen model's own, read from the spec the catalog
publishes for it — what a video generates from (a prompt, a first frame, a first and a last frame,
or a set of reference images), the frames it honours and the lengths it generates — so a mode or a
frame it does not have is never offered, and choosing an executor that has less moves the request
to the nearest value it does publish and says so. There is no style picker and no per-output dialog
— the requirement text says what the style is.

- **Entry points.** The canvas add menu's _Generate_ group opens an image, video or document
  generator at the centre of the view; _Create from selection_ opens one beside the selection with
  the selected resources already attached as references. More are added from the composer: picked
  on the canvas, or uploaded — an upload is imported beside the frame and is a reference while it is
  still arriving.
- **References are held by node and pinned when asked.** A generator keeps node ids; the revision
  a Run receives is pinned at the moment the person presses Generate, which is the revision they
  are looking at. A reference still being imported or analysed waits (Generate stays disabled and
  the reference shows why); one with nothing a model can read is refused when picked and marked if it becomes so.
  A deleted node leaves the references it was in.
- **References are optional.** A generation reads its references when it has them and its prompt
  alone when it has none. Whether an Action needs a selected resource is a property of the Action
  (`SpaceActionDefinition.minInputs`): generations need none, transformations (remove background,
  split layers, slice stickers, add subtitles) need the resource they transform. The same number decides the canvas
  request, the derivation engine and the Agent tool schema, so the three cannot disagree.
- **A generator is a draft, not a node.** It lives in the session (`generator-store`), it is not
  written to the Space and it has no history. Generating sends the frame with the request
  (`outputFrame`); the output node is reserved in exactly that frame, and the generator steps aside
  once the reserved node stands in it. A Run that ends without publishing gives the frame back
  with its prompt and references, so asking again is one click.
- **Prompt-only output carries no lineage.** With no references there is nothing to derive from: no
  `derives-from` Relations, a document drafted without retrieval or citations, an image or video
  generated from the direction alone.

When a source still needs preparation, the Run says so as a stage on the output node that was
already reserved when the user clicked. A disabled menu entry is reserved for the cases that cannot
be fixed by waiting: a selection larger than a Run can pin, or a selection with nothing a model can
read, each stated plainly.

The same rule covers content that arrives from outside. A pasted media link already says what it
will become - a link to a page is saved as a website, and a link to media says whether it is audio
or video - so its node is reserved the moment the link is dropped, before anything is downloaded.
Arriving media is ordinary canvas content from the first moment: it can be moved, selected and left
alone while it finishes, and it survives a restart. The import is asked for the kind the link
promised and must publish into the asset the node holds, so the node the canvas has been showing is
the node that settles. Work names the node it belongs to, so the node shows the stage it is in and
offers to stop it, while the Task Center carries the same work as a Run. An output's `derives-from`
Relations are written with the node, not when it settles, so lineage is visible for the whole time
the work takes rather than appearing at the end. Nothing is left behind: an import that fails or is
cancelled takes its reserved node and its asset away.

## Reservation

Any Run that will put content on the canvas reserves its output node as it is created, inside the
same transaction, so a Run cannot exist without the node it owes content to. This is one mechanism
for every such output — an Action's output, generated speech, an audiobook, a dubbed video, the two
tracks separation pulls apart — and it is what makes the work visible: the node shows its stage from
the moment it is asked for, its `derives-from` Relations are written with it rather than at the end,
and the Task Center carries the same work as a Run.

A reservation names where its output intends to publish; the file itself is named by whoever writes
it, which is also what settles the node, so a path reserved for a file that is never written is
simply forgotten. Placement is either _derived_ — beside its sources, at the size the output will have — or _framed_
— exactly in the frame a generator asked for. A reserved node holds only its name, that path, the
size it will be laid out at,
and labels — never knowledge, which is either established by its own published file or kept of its
source by the rules below.

A reservation never outlives its Run. A Run can stop at any step, so the question "is this node
still waiting?" is answered by the Run's own outcome rather than by whichever step happened to fail:
when a Run ends without publishing, its reserved outputs are settled as failed. Which field says so
(`processingState` for an asset, `derivationState` for a document) is recorded when the output is
reserved, so nothing has to re-derive it later.

The relationship holds in the other direction too. Deleting a reserved output calls off the Run
that owes it content, the way deleting a node cancels the enrichment queued for it — work nobody is
waiting for stops. Publishing into a node that is gone fails instead of succeeding quietly: a Run
cannot report a result nobody can see, and it cannot resurrect what a person removed, so a repeat
of the same work starts over cleanly rather than finding the deleted node and calling itself done.
A deleted output that is restored shows that its work is over rather than spinning forever.

## Settling

A derived node settles onto an asset the Space itself published, and it reaches the same standing
an imported node has. Every publisher states the same facts about its file — where it is, what it
is called, its revision, its size and the cover the canvas shows — so a node says the same thing
about its asset no matter which work produced it. It carries its own cover, made from the file that
was just published rather than borrowed from its source: the picture is new even when its subject is
not, and the geometry that cover reports is what gives a rendered video its aspect ratio on the
canvas. A cover made for an output that then fails to publish leaves with its file. What its new
asset still has to say about itself is then scheduled exactly as an import's is, and the payload
decides what that is.

## Inheritance

What a derived node keeps of its source is a property of the transform, so it is declared once,
for every output made from one source, in `spaces::derivation::inheritance` — not decided by
whichever code happens to publish it. Everything the published file establishes (path, revision,
size, cover, geometry) is always the output's own. What can be kept is knowledge about the content:

| Facet    | Field             |
| -------- | ----------------- |
| Labels   | `tags`            |
| Timeline | `durationSeconds` |
| Sound    | `mediaAnalysis`   |
| Speech   | `mediaKnowledge`  |
| Picture  | `visualKnowledge` |

| Output                                                                 | Keeps                                    |
| ---------------------------------------------------------------------- | ---------------------------------------- |
| Subtitled video                                                        | Labels, Timeline, Sound, Speech, Picture |
| Dubbed video                                                           | Labels, Picture                          |
| Edited video                                                           | Labels                                   |
| Separated vocals                                                       | Speech                                   |
| Upscaled image                                                         | Labels, Picture                          |
| Background or object removed                                           | Labels                                   |
| Separated background, extracted object, depth map, new view, narration | nothing                                  |

Kept knowledge is re-pinned to the published asset, which is what tells enrichment it has nothing
to read again: adding subtitles schedules no work at all. Knowledge that is not kept is absent,
which is what asks enrichment to establish the output's own — a dubbed video is measured and
transcribed afresh, an edit re-reads its new timeline. Only knowledge that is current for the source
is kept; a stale reading is not passed off as describing a new file. Labels a person gave the
output while it was being made stand.

Some things are never kept. Provenance (`origin`, `creator`, `externalSource`) is the source's own,
and what explains a derived node is its Relations and its Action record. Annotations (`comments`,
`imageEdit`, `videoEditProject`) belong to the node they were made on; an edit is already rendered
into whatever was derived from it. Outputs made from knowledge rather than one asset — generated
images, videos and documents, visualizations, the layers a picture is split into — are new works.

The reservation enforces this: a reserved output holds only its name, the path and size of the
asset it will publish, and labels. A reservation that already carries knowledge has taken it from
somewhere it should not, and it cannot publish. Generated speech, audiobooks and separated tracks
go through the same two rules: narration is a new work and keeps nothing, a dubbed video keeps the
picture it did not change, separated vocals keep the words they still contain.

## Comparison

Whether a derived picture can be laid over its source is a property of the transform too, declared
beside what it keeps (`DerivedOutput::compares_with_source`): an upscale, a removed background or
object and an extracted object are the source's picture, frame for frame, with something done to
it. A depth map is a measurement of the picture, a new view is another picture of the subject, and
sound or video differs in what the eye cannot lay over — none of them compare. The action a
derivation records is read back to its output through `ImageAction`, the one place that names both.

What a comparison shows is the input the derivation read, not the source as it looks today. The
input is the asset rendered with the edit it had then, and the derivation recorded both; editing
the source afterwards does not change what an output was made from. An unedited read is the asset
itself; an edited one is rendered by the same renderer the derivation used and cached under its
input revision, which already names the asset and the edit together. Only a replaced asset makes
the input unrecoverable, and then the comparison is not offered: there is nothing honest to show.

The comparison opens from the derived node's bar — in its access group beside details and export,
because comparing reads the node and makes nothing. The entry belongs to the output, not to the
lineage line: the line points at the source as it is today, while the comparison shows the input as
it was read, and the line is drawn only while the selection explains it.

The viewer is the whole window, opaque and dark in either theme. It opens at actual size from the
centre: fitted, an upscale and its input look alike, and the comparison would seem to show nothing.
A picture larger than the window pans to its edges and no further; a smaller one stays centred and
is never enlarged past its own resolution by fitting. The divider stays put on screen while the
picture moves beneath it, is kept on the picture, and is drawn to read on light and dark pictures
alike. Zoom steps through powers of two (`+`/`−`), `0` fits and `1` returns to actual size. Geometry
is one pure model (`ComparisonFrame`); the stage mounts with each opening, so nothing is reset by
hand. The canvas rasterises a picture to the size of its node, which is right for a canvas and
wrong for judging an upscale, so the comparison is never drawn in place.

## Reuse

A derived node records its Action, pinned parameters, sources and execution identity. That is
everything a repeat needs, so reuse reads the result rather than capturing a workflow in advance.
