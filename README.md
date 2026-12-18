# Mufradat

A local web app for building your Modern Standard Arabic Anki deck, one word at a time.
Nothing is generated or paid for unless you press the button for it.

## Words

The project says each thing one way, in the screens, the API, the code, the specs and this file; `src/glossary.test.ts` keeps the sentences to it.

| Say | It is | Never |
|---|---|---|
| word | one headword with its details, tags, hints, forms, example and clips, and its approval | card, note, entry |
| entry | a row of the frequency list or of the Wiktionary data | for a word |
| headword, English meaning, English hint, Arabic hint, example, example translation, target | the parts of a word | lemma, sentence |
| clip | one recording: of the word, of the example or of a form | slot |
| not started, in progress, ready, approved, suspended | where a word stands | draft, todo |
| Anki card, Anki note | a Recognition or Production card of a word in Anki, and what Anki holds for a word | card or note alone |
| the Anki deck “name”, subdeck | the one deck that `deck_name` names, and a deck inside it | the deck, the root, Arabic |
| flag | an Anki flag, by colour, each colour standing for what is wrong with the Anki card | error |
| suspended, leech, marked | what Anki shows of a word; Mufradat can ask for the first two | |
| change | a request from Mufradat to Anki: a flag, a suspension, the leech tag | edit, request |
| waiting for Anki, applied | a change the add-on has not yet done, or has done | pending, acknowledged |
| edited since Anki had it | an export would update the Anki note | changed |
| sync, export | Mufradat reads what Anki has; Mufradat builds a package that Anki imports | |
| backup, workspace | a saved copy of the workspace; the folder of the database, the clips and the backups | snapshot, root |
| in Mufradat | | here |

A change in Mufradat reaches Anki in one of two ways. What Mufradat owns (the text, the hints, the forms, the example, the clips, the details and the tags) goes with the export. What Anki owns (the flags, the suspension, the leech tag and the deck) is read by the sync and changed by asking the add-on.

## Run

    mufradat            # prints http://127.0.0.1:3000; open it yourself
    PORT=3100 mufradat  # another port

From a checkout (Node 24 and the pnpm in `packageManager`): `pnpm install && pnpm build && ./bin/mufradat`.
With Nix: `nix build`; the flake's `overlays.default` adds `mufradat` to nixpkgs.

## The flow

1. **Continue**, on the home page, opens the word you edited last that is not approved, or, when none is left, the most frequent word you have not started. You can also pick a word from the list or find it with the search bar. Opening a word makes it from Wiktionary.
2. **Edit** the word where it is shown (The word screen).
3. **Make the example and the clips**, if you want them: an example from a Mistral agent, a clip from Google TTS or an MP3 you upload (Examples and clips).
4. **Approve**; it opens the next word. Editing an approved word takes the approval back.
5. **Export** the approved words of the search last made, as one Anki package (Export).
6. **Sync with Anki** to see what Anki shows of your words, and to ask Anki for changes (Anki).
7. Now and then, **Prune audio**, in the menu (the ⋯ button at the right of the top bar). Audio files are named by the hash of their bytes and are never deleted when a clip is removed or replaced, a form is removed or a word is reset, so they pile up. It counts the files that no clip refers to, asks, and deletes only those; a clip whose text changed since it was made still refers to its file, so that file is kept.

## The word screen

The text is edited where it is shown and saves when you leave a field or press Enter. Each side of the word has its own hint in quiet text under it: the Arabic hint under the headword and the English hint under the English meaning. In the Anki deck the Arabic hint is on the front of the Recognition card, and the English hint on the front of the Production card and the back of the Recognition card. Regenerating never overwrites what you typed. The forms sit in one compact panel under the headword, whose border shows the state of their clips (dashed when a form has none, amber when one is out of date, red on a failure); the pencil icon at its right opens the dialog where they are edited, and with no forms the panel is dashed, says No forms, and shows a plus icon instead. The bar at the bottom says what the word still needs, and offers Approve, or Next once it is approved or suspended.

The top row has the word counter and three buttons. What each holds follows who owns it: the **Details** dialog holds what only Mufradat owns, which reaches Anki with an export, and the **In Anki** dialog holds what Anki owns, which Mufradat can ask the add-on to change.

- **Reset word**, the ↺ button, asks first, and then deletes the word with its example, forms, tags, changes waiting for Anki and clip rows, so that it is back to Not started: an approved word leaves the export, and a word you added outside the frequency list leaves the list and is found again by searching for it. The clip files stay in the workspace until Prune audio removes them. The word keeps the id it had, so that when you make it again an export updates the Anki note it already has.
- **Details**, the tag icon, opens the part of speech, gender, root, verb form and the tags. A tag has no spaces (typing Lesson 1 stores lesson_1), is saved when you press Enter or leave the field, and does not take an approval back. The tags leech and marked are refused, as Anki sets those two itself.
- **In Anki**, next to it, opens what Anki shows of the word and the changes Mufradat can ask for: a flag for each Anki card (the Recognition card, and the Production card of the thousand commonest words), and the suspension and the leech tag of the word. The button carries the badges of the word (Anki).
- **Suspended**, a switch in the In Anki dialog, sets the word aside at once, keeping its approval: Continue and the arrows skip it and the export leaves it out, while it stays in the list and in every search, marked suspended and last in the default list, and the Suspended tab of the list shows all such words. It asks Anki to suspend the word's Anki cards too, once the add-on has applied the change. A word is suspended when all of its Anki cards are, so a word that Anki suspends, a leech for example, is suspended in Mufradat after the next sync, and a word with only some of its Anki cards suspended is not. Switching it off brings the word back, and Reset word also takes back a suspension that Anki has not taken yet.

## Examples and clips

The word and the example each have a capsule of icon buttons at the right of their field: Play (it shows that the clip is playing and is disabled meanwhile; a clip you make or upload plays by itself, after the one that is playing, if there is one), Generate (Regenerate once there is a clip), Upload and Remove, and on the example also New example, set apart by a divider. The capsule holds icon buttons of 24px (32px from 1024px wide): one row above its field below 640px, and one column at the right of its field from 640px, where the field is kept at least as tall so nothing moves; the text stays centred on the page. Its border shows the state of the clip: dashed when there is none, amber when the Arabic changed since the clip was made, red while a failure is shown. While something is generated, uploaded or imported, a spinner replaces the icon of the play button (or of the Export icon, or the label of the button), so nothing on the page moves. Removing a clip takes the word's approval back and leaves the audio file in place until Prune audio. A failure is shown under its text and changes nothing else.

The app calls the agent set by `mistral_agent_id` and `mistral_agent_version` in the config (Settings and files), so the Mistral API key must belong to the workspace that owns it; the agent holds the instructions, model and sampling settings. The app sends the fields of the word that are not empty as a JSON object (`headword`, `pos`, `english`, `gender`, `root`, `verb_form`, `forms`, `hint`, `hint_ar`, and the `current_example` when the word has one, so that the agent writes another sentence); a word with no English meaning gets no request, only an error. The agent answers with a JSON object of `sentence` and `translation`, which the word keeps. The app saves the answer only if the sentence has 2 to 12 words, is Arabic, has no square brackets and has a vowel mark on every word, and the translation is not Arabic (the rules of the agent's prompt that code can check). The agent does not name the target, so the app marks the headword or a form of it as it does for a typed example (below); when the headword is not in the sentence or stands twice, the sentence is kept unmarked: select the letters you are teaching.

An example you type is marked the same way when you leave the field, looking for the headword and then the forms (also with a preposition, conjunction or pronoun attached, which are left out of the mark). While you edit, selecting letters marks exactly those letters instead, part of a word included when you leave the field: the letters selected last are marked, so you can adjust the selection for as long as you like, and to take a mark away you delete its brackets in the field (only a sentence you newly type is marked by itself). There is no button and nothing to type; the brackets in the field are the same mark and may be typed.

## Export

The download icon right of the Search button on the home page (hover it to read how many words it exports) opens a dialog that exports the approved words of the search last made, as one Anki package, handed to your browser to save where you choose. With nothing searched that is every approved word; with `tag:re:lesson_.*` it is the approved words of those lessons, all of them and not just the page shown. A suspended word is not exported. The icon is disabled when the search finds no approved word, and a search the bar cannot read is named under the bar. Text typed in the bar changes nothing until it is searched.

There is one Anki deck, the one `deck_name` in the config names, and the dialog's optional Subdeck (`Lec 3`, or `Lec 3::Verbs` for a deeper level; blank for that deck itself) says where the Anki cards that are new to Anki go inside it. A word the last sync found in Anki is put in that deck itself, where an import leaves it anyway, so that no empty deck appears; the package declares only the decks some Anki card is in. The dialog says how many words are new and how many Anki already has, and, before the first sync, that Mufradat is not synced with Anki yet. The subdeck's explanation is behind its info icon. The last subdeck used is offered next time but never filled in for you. The file name ends with the subdeck. Each word's tags go into the package as Anki tags, after its pos:: and rank:: tags. The deck description is the one `deck_description` in the config holds. Nothing is written to the workspace. The same words always give the same bytes. What Anki does with a package is under Anki.

## Anki

Sync with Anki, in the menu (the ⋯ button at the right of the top bar), reads the Anki deck that `deck_name` in the config names, and its subdecks, and every other Anki card of your words, from Anki's collection file (`anki_collection` in the config, the first Anki profile by default). It reads a copy of the file, so Anki may stay open, and it writes nothing to Anki; nothing syncs by itself. The dialog says how many of your words Anki has and as how many Anki cards (a word has a Recognition card, and the thousand commonest words also a Production card, so Anki has more Anki cards than words), and also counts the words Anki has suspended and the words with only some Anki cards suspended, the words with a change waiting for Anki, the words edited since Anki had them (an export would update their Anki notes), the approved words that are not in Anki, the Anki cards of your words found outside that Anki deck, and the Anki notes in that Anki deck that are not words in Mufradat. A failed sync says why and keeps the sync before it.

After a sync the word list marks each word with small badges beside its English meaning, and the In Anki button of the word screen carries the same ones, and also one for a suspended word and one for a change waiting for Anki: each flag once, suspended or only some Anki cards suspended, the leech tag, marked. Each badge has its name as a title. A word edited in Mufradat after Anki last had it is edited since Anki had it: export and import it again.

The changes Mufradat asks of Anki (a flag, the suspension, the leech tag) are not an edit of the word, so they take no approval back and change no edit time. The In Anki dialog says how many changes are waiting for Anki, with one Discard that takes them all back, until the add-on has applied them (The Anki add-on), and a flag is cleared by hand there, with Clear flag, never by approving.

### Anki flags

Six of Anki's seven flags are reserved, one kind of error each, so that a flag set in a review session says what to fix. Name them like this in Anki too (Browse, the sidebar, Flags, right-click a flag, Rename), or the colours will be forgotten; the names are kept per Anki profile, are not synced to other devices and AnkiDroid ignores them. Mufradat never reads them.

| Colour | `flag:` word | Name in Anki | Meaning |
|---|---|---|---|
| purple | `hint` | Hint missing | a similar word exists and the English hint that tells them apart is missing |
| red | `audio` | Audio wrong | the audio is missing or wrong |
| orange | `arabic` | Arabic wrong | the vowel marks or the spelling are wrong |
| blue | `english` | English wrong | the English meaning or the example translation is wrong |
| green | `example` | Example poor | the example sentence is unnatural or does not make the word clear |
| pink | `forms` | Forms/details wrong | a plural, masdar, root, gender, verb form or part of speech is wrong |
| turquoise | none | | free for your own use |

### What Anki does when you import a deck again

Tested against Anki 26.09. Anki matches an Anki note by the id Mufradat writes into it and never by deck or by field text:

- An Anki note that Anki already has is not duplicated and its Anki cards stay in the deck they are in, whatever deck the package names. The package's deck decides only where an Anki note that is new to Anki goes. Anki creates a deck for any Anki card of the package that points at it, also when that Anki card's Anki note is elsewhere, which is how an empty deck can appear; so an export names the subdeck only for the Anki cards that are new to Anki as far as the last sync knew, and a sync that is out of date can still leave an empty subdeck behind. An import never moves an Anki card: to put the Anki cards you already have into subdecks, use Change Deck in Anki (Browse, select the Anki cards, Ctrl+D); the next sync sees them there.
- Its fields are updated when the package's Anki note is newer than Anki's (always, if Update notes is set to Always), and its tags are replaced by the package's. Tags you added in Anki and the leech and marked tags are removed, and a package cannot carry leech or marked.
- The description of an Anki deck is set from the package: an import replaces the one Anki has with `deck_description`.
- The flag, the suspension, the due date, the intervals, the memory state and the review history of an Anki card Anki already has are never touched by an import, so importing again cannot lose what you learned. For the same reason it cannot set or clear a flag or a suspension: that is the add-on's work.

### The Anki add-on

An import cannot change an Anki card Anki already has, so the flags, suspensions and leech tags you set in Mufradat reach Anki through a small add-on, `anki-addon/mufradat`, that runs inside Anki. Mufradat writes the changes still waiting to `anki-changes.json` in the workspace; the add-on applies each one once, when a profile opens, after an import or any edit of an Anki note, and from Tools, Apply Mufradat changes, and lists the ones it has applied in `anki-applied.json`, which Mufradat reads on its next request. Each change is one undo step in Anki. A change for an Anki card Anki does not have yet waits and is applied once an import has brought the Anki card.

It changes an Anki card only with Anki's own operations (set a flag, suspend, unsuspend, add or remove a tag), never in the collection file, so the due date, the intervals, the memory state and the review history of an Anki card stay exactly as they were, also for an Anki card in learning; unsuspending brings an Anki card back to where it was, and a buried Anki card stays buried. Its tests prove that on review and learning Anki cards (`cd anki-addon && python -m unittest discover -s tests`, with Anki's Python library, which ships with Anki or installs with `pip install anki`).

Install it once, with a symlink, and restart Anki; take a backup in Anki first (File, Create Backup):

    ln -s "$PWD/anki-addon/mufradat" ~/.local/share/Anki2/addons21/mufradat

If your workspace is not `~/.local/share/mufradat`, change the two paths in the add-on's config (Tools, Add-ons, Mufradat changes, Config). Anki's own flag, suspension and leech remain yours to set in Anki too; a change made in Mufradat and applied once is never applied again, so what you then set in Anki stays. An import still removes the leech tag of every Anki note it updates, as above; set it again in Mufradat if you want it back. A leech change also moves Anki's time on the Anki note, which a flag or a suspension does not, so an import skips a text edit made in Mufradat before it and not yet exported, unless Update notes is set to Always: export the word before you change its leech tag.

Learning is lost only when an Anki note is deleted in Anki: a word that is reset and made again has the id it had, so an import updates its Anki note.

## The search bar

The bar on the home page searches, filters and sorts the one list. Words you type are looked for in the Arabic and in the English, ignoring vowel marks and the differences between أ إ آ and ا, between ى and ي, and between ة and ه; a word of four letters or more still matches with a typo, and the closest match comes first. When the query has text or a free-text `re:` pattern, the Wiktionary entries that have no word yet are searched with your words and the frequency words, and show as not started. Terms are separated by spaces and all of them have to hold, at most 12 of them; a comma inside a field means or, at most 12 values. A term the bar cannot read, or a quote that is not closed, is named under the bar and no words are listed.

The fields are `status:` (`not-started`, a word you have not opened; `in-progress`, the word still needs something; `ready`, nothing is needed and it is not approved; `approved`; `suspended`, all of its Anki cards are suspended, in Anki or by the Suspended switch of the In Anki dialog), `pos:`, `rank:` (a number, a range such as `1-500`, or `none` for a word outside the frequency list: a word you added yourself and, in a text or `re:` search, a Wiktionary entry), `root:` (vowels ignored), `gender:` (`m`, `f`, `m+f`), `verbform:`, `edited:` (a span such as `7d`, `12h` or `2w`, or `none` for never), and `tag:` (the whole name, ignoring case). A minus in front of a field term takes the words out; to find text that starts with a minus, quote it. `sort:` orders by `rank`, `edited`, `arabic` or `english`, a minus is descending and words without a value come last; only one `sort:` is allowed. After a sync, `flag:` finds a flag by its colour (`purple`, `red`, `orange`, `blue`, `green`, `pink`, `turquoise`) or by what it stands for (`hint`, `audio`, `arabic`, `english`, `example`, `forms`, in the table below), or any flag or none (`any`, `none`), so `flag:red` and `flag:audio` find the same words and `flag:any -flag:turquoise` finds every word marked as wrong. `anki:` takes `leech`, `marked`, `missing` (the word is nowhere in Anki; add `status:approved` for what still needs exporting), `edited` (the word was edited in Mufradat after Anki last had it, so an export would update the Anki note) and `waiting` (a change made in Mufradat has not reached Anki yet). `flag:`, `status:suspended` and `anki:leech` go by what the word's Anki cards will have once the changes made in Mufradat have reached Anki. Each matches when any of the word's Anki cards has it, and none but `waiting` match before the first sync; `flag:any anki:edited` is the list of words marked as wrong that Anki does not have in their fixed form yet.

### Patterns, always written re:

A pattern is written with `re:` in front of the value, in every place a pattern can go: `re:kitab.*` looks in the Arabic and the English of the free text, `tag:re:lesson_[0-9]+` in the tags and `root:re:ك.تب` in the root. It is the only way in: a plain `tag:` or `root:` value is the whole name as typed, and the fields that take fixed values (`status:`, `pos:`, `rank:`, `gender:`, `verbform:`, `edited:`, `sort:`) refuse a pattern. Quotes are always literal, never a pattern. A value that starts with `re:` is one pattern, commas included, so `{1,2}` needs no escape; after a comma, another `re:` starts another pattern. A pattern matches the same folded text as plain search (lowercase, no vowel marks, أ إ آ as ا, ى as ي, ة as ه) and is folded the same way itself, so `re:مدرسة` and `tag:re:Lesson_1` find what you mean; it matches anywhere inside the field, and `^` and `$` hold it to the start and the end.

Inside `re:` a piece of the pattern is: a literal character; `\` before ASCII punctuation to take it literally (`\*`, `\{`); `.` as any one character but a newline; the classes `\d`, `\w`, `\s` and their capitals (any letter or digit counts, Arabic included); `\p{Arabic}`, `\p{L}`, `\P{N}` and the like, the general categories and the scripts by their Unicode names (Unicode 17.0); `[a-d2-6]` and `[^a-z]`, with those classes and escapes allowed inside them; the escapes `\n`, `\t`, `\r`, `\f` and `\v`, `\x41`, `\x{643}` and `\u0643` for one character; `^` and `$` for the start and the end of the field and `\b` and `\B` for a word edge and its opposite; the quantifiers `?`, `*`, `+`, `{2}`, `{2,}` and `{2,5}`, up to 100; and `(abc|123)` for either side. Nothing else: no capture groups, no lookarounds, no backreferences, no lazy or possessive quantifiers and no flags such as `(?i)`, and a pattern always matches in time proportional to the text however it is written. A pattern the bar cannot read is named under it. Because the text is folded to small letters before the search, `\p{Lu}` finds nothing, while `\P{Lu}` finds everything.

In a pattern, `\x41` and `\u0041` are one character each; any other letter, digit or non-ASCII character after a backslash, such as `\q`, is an error; `a{2}` means exactly two `a`, and a `{` that starts no quantifier (`a{,3}`, `a{2`, a lone `{`) is an error, to be written `\{`; `[[:alpha:]]` is refused; and `.` does not match a newline.

A pattern term only filters: it never ranks, so a query of patterns alone keeps the order of the frequency list, and the fuzzy words you type still bring the closest match first.

A `*` in a tag is the character itself; for a pattern over tags write `tag:re:lesson_.*`. `status:in-progress` and `status:ready` tell whether a word lacks something or nothing. The tests in `src/lib/query/` hold the exact behavior of every term: this section only explains it.

The download icon right of Search exports the approved words of the search last made (Export).

Without a `sort:` the words come in the order of the frequency list, the ones you added last, and with text the closest match first; only the list with nothing typed puts the words you are working on at the top. The In progress and Ready tabs add `sort:-edited`.

## Backups

Backups in the menu (the ⋯ button at the right of the top bar) opens the list of backups. A backup is the whole workspace at one moment: the database and every audio clip it needs, so a restore never needs audio generated again.

- Taken automatically, with no setting: once a day, on the first visit of the day that finds words. Nothing else takes one on its own. Back up now takes one when you want it.
- Kept: the newest 14 daily backups, and at most 1 GiB for all of them together; a clip that several backups share counts once. The newest daily backup is kept even when it alone is over the limit. Backups made with Back up now, and imported ones, are never removed on their own and do not count toward the limit.
- Restore brings the workspace back to a backup, and ends on the home page. Nothing is saved of the state it replaces, so make a backup first if you may want the current state back. A backup that is damaged, written by a newer Mufradat, or missing audio is refused and nothing changes. Delete… asks first and cannot be undone.
- The dialog also names any clip whose audio file is missing from the workspace, with a link to its word, and any problem the database reports about itself.
- Download saves a backup as one zip file with the database, a manifest and every clip, so a copy can live somewhere other than this computer. The dialog says when you last downloaded one; a download that is cancelled part way does not count.
- Import backup… takes such a zip, checks it (it must be a whole, consistent backup of this app, from this version) and adds it to the list as an Imported backup; it changes nothing by itself. Restore then brings the workspace to it, which is how a new computer or an empty workspace gets the words and the audio back. A backup can be hundreds of megabytes; the limit is 3 GiB.
- Prune audio never touches a backup's own copies of the audio.
- These backups are on this computer. Copying the workspace folder copies them too.

## Layout

One centered column, 44rem wide on small screens and 58rem from 1024px up, where text, controls and spacing are about 1.2 times as large, the size that 120% zoom gives on a 1920×1200 screen at 100% zoom. The sizes are CSS variables in `src/app/globals.css`, set once and overridden once for the larger screens; browser zoom and the system text size still apply.

## Keyboard

On a word, while no field has focus and no dialog is open: Ctrl+← and Ctrl+→ open the previous and the next word of the list the word was opened from, leaving the current one as it is (a word opened from Continue or from the list with nothing typed walks the frequency list by rank, and a word made outside it has no arrows then). A word that has just left the list it was opened from, such as a word you started in the words not started, goes to where it stands in that list, Ctrl+↑ plays the word and Ctrl+↓ plays the example (nothing happens while that clip is already playing). The list is read again on every press, so in a list sorted by last edit the order changes as you edit. The keys are matched by their position, so they work in any keyboard layout. Keyboard shortcuts in the menu (the ⋯ button at the right of the top bar) lists them.

## Pages

- `/` every word, 30 a page, found with the search bar. With nothing typed: the words you are working on first (latest edit on top, "in progress" or "ready"), then the words you have not started by frequency, then the approved ones. The tabs above the list show how many words are in each state and filter by it. A word made outside the frequency list shows a dash for its rank. `/?q=…&page=N` is a query and a page
- `/next` goes to the word Continue opens, creating it the first time
- `/words/<id>` one word
- `/open?rank=N` and `/open?headword=…&pos=…` go to a word, creating it the first time

## Settings and files

- Workspace (`~/.local/share/mufradat`, or `MUFRADAT_WORKSPACE`): `vocabulary.db`, `audio/` (named by the hash of the audio), `snapshots/` (the backups, with their own copy of the audio).
- Icons and share image: `src/app/icon.svg`, `favicon.ico`, `apple-icon.png`, `opengraph-image.png` (Next uses it for Twitter cards too): a stack of flashcards, the letter م in Scheherazade New Bold on a highlighter stripe, on a dark tile. They are static files; Next adds their tags to every page.
- Config `~/.config/mufradat/config.toml`, readable only by you (`chmod 600`); the app refuses to read it otherwise:

      mistral_api_key = "..."
      mistral_agent_id = "ag_..."  # the Mistral agent that writes the examples
      mistral_agent_version = 1  # its version; there is no default for either, a word shows the error until both are set
      google_credentials_file = "~/.config/mufradat/google-credentials.json"  # service account or application default credentials
      audio_rate = 0.9
      # tts_voice = "ar-XA-Chirp3-HD-Achernar"  # an Arabic voice of Google Cloud Text-to-Speech; Settings offers the list
      # deck_name = "Arabic MSA Core"  # the one Anki deck: export puts Anki cards in it or in a subdeck of it, and Sync with Anki reads it and its subdecks
      # deck_description = "The most common Modern Standard Arabic words in frequency order, with fully vowelled examples."  # what Anki shows for that deck
      # anki_collection = "~/.local/share/Anki2/User 1/collection.anki2"  # read by Sync with Anki, never written
      # model_id = 1700000000002
      # workspace = "~/.local/share/mufradat"  # the folder of the database, the clips and the backups

  `MISTRAL_API_KEY`, `GOOGLE_APPLICATION_CREDENTIALS`, `MUFRADAT_ANKI_COLLECTION` and `MUFRADAT_WORKSPACE` override the file.
  Settings, in the menu, shows every one of these keys, each as its label and a field (the voice is chosen from the list of Arabic voices of Google), and changes the file: it keeps the comments and the keys it does not know, keeps the file readable only by you, takes a key out when its field is emptied so that its default applies, never shows the Mistral API key again once it is set, and shows a value that an environment variable decides without letting you change it. A change is in use from the next request, also a change of the workspace folder, which opens the folder named, with the words that are in it, or none. What a label cannot say is behind an info icon: Settings and the other dialogs keep their text short, and an icon shows its text on hover, when Tab reaches it and on a tap, and Escape takes it away without closing the dialog. The deck description is written into the package of an export, and importing the package sets it on the deck in Anki, replacing the one there.
  To update the Anki notes Anki already has that were exported under another note type id, set `model_id` to the value they were first exported with.

## Development

    pnpm test        # vitest: the store, approval rules, paging, search, Anki export and sync, settings, the vocabulary
    pnpm typecheck   # tsc --noEmit, for the app and for the Cypress specs
    pnpm e2e         # Cypress against a production build; never part of pnpm test
    pnpm e2e:open    # the same, in the interactive runner
    cd anki-addon && python -m unittest discover -s tests   # the add-on, on throwaway collections; needs `pip install anki`

`pnpm e2e` builds the app, starts it on port 3100 (`E2E_PORT`) with an empty temporary workspace and no API keys, so it cannot touch your words or spend credits, and removes everything afterwards. `E2E_SKIP_BUILD=1` reuses the last build, and Cypress options pass through: `pnpm e2e --spec cypress/e2e/list.cy.ts`.
The specs run in one browser everywhere, locally and in CI: the Chrome for Testing version pinned in `cypress/browser.json`, which `pnpm e2e` downloads once into `~/.cache/mufradat/browsers`. To move to a newer Chrome, change that version; both places follow.
CI runs the type check and the unit tests beside the add-on's tests and `pnpm e2e`, and builds the Nix package when the lockfile or the Nix files change: after a change to `pnpm-lock.yaml`, update the `hash` in `nix/default.nix` to the one the failed build reports.
Cypress downloads its own binary on `pnpm install`; on NixOS that and the downloaded Chrome need `nix-ld`. Set `CYPRESS_INSTALL_BINARY=0` to skip the download when only the unit tests are needed.

The design follows the Notion design system: warm neutrals, soft surfaces, small corners and the system UI font. The colours are CSS variables in `src/app/globals.css` (light, and dark under `prefers-color-scheme`) and the Tailwind names in `tailwind.config.js` point at them, so no component names a colour of its own. Every text, border, focus and fill pair meets WCAG 2.2 AA in both schemes. Controls are 36px high, and 44px from 1024px up and on touch screens. Arabic uses Scheherazade New (in `public/`, the Anki card uses it too).

The Recognition and Production card templates and CSS in `data/template/` are the note type "Arabic MSA Word"; the export test pins them.
