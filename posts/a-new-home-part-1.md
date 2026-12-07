---
title: OpenSpeaks Archives, a public language archive with a new home (part 1)
date: 2026-12-07
authors: Subhashish Panigrahi
summary: The recordings our tools helped improve now have their own home, the OpenSpeaks Archives website.
---

In August we [posted](https://diff.wikimedia.org/2026/08/07/openspeaks-tools-update-subtitler-tome-and-bento-go-stable-meet-media-dashboard/) on Diff about Subtitler, Tome and Bento going stable. Since then these tools have gone through many updates and fixes. The recordings these tools contributed to improve now have their own home: the OpenSpeaks Archives website at [archives.theofdn.org](https://archives.theofdn.org/). We cover in a two-part post about this archive, what changed with the tools, Ho-language activist Ganesh Birua's experience from a testing session of Subtitler, and what we're fixing next.

## Unveiling OpenSpeaks Archives website

![Home page of the OpenSpeaks Archives website, with the heading "voices in 22 languages, from the people who speak them", the counts of sessions, files and recorded words, and a map of South Asia marking the languages](/blog/openspeaks-archives-home.png)

We just launched the brand new website of OpenSpeaks Archives as we join in Kochi many other South Asian archivists at the [Open Digital Archives Conference 2026](https://indicarchive.org/odac-2026/). Incidentally, the organiser, [Indic Digital Archive Foundation](https://indicarchive.org/), was co-founded by a Wikimedian, Shiju Alex, who mentored me into the Wikimedia movement.

The OpenSpeaks Archives website now holds over 72,316 audio-visual recordings in 22 languages, grouped into 33 recording sessions, with 111 subtitle files. The languages are Awadhi (Allahabadi variety), Bangani, Bonda, Garhwali (Jaunpuri variety), Gorum, Gujari (Van Gujjari variety), Ho, Jaunsari, Juang, Juray, Karbi, Kumaoni (Johari variety), Kusunda, Lambadi, Odia (Northern variety), Raji, Rongpo (Marcha variety), Santali, Sheshi Kham, Sora (Lanjia variety), Sri Lanka Malay and Tharu (Saptariya variety).

The archive's foundation is built with machine-readable open metadata that the UI transforms into human-readable records. Every recording on the site is stored as a Tome record, the JSON file Tome saves. We started integrating Wikidata into Tome separately some time back in all possible ways. So, we use Tome to build metadata files for each new recording on the archive which will become the source of truth. When we contribute media on Wikimedia Commons, the same JSON file helps create the human-readable metadata on Wikimedia Commons. Since Wikidata properties are already used in Tome, it takes only a few minutes to submit records from the archive to Wikimedia Commons.

We plan to package the Archive's backend in a manner any community-based archive can easily build their own archive website easily. The workflow is straightforward: a documenter describes a recording once in Tome, and the archive builds its pages, a Dublin Core copy, CSV and BibTeX downloads from that one JSON file. The [data page](/data/) lists which Tome field maps to which Dublin Core and CSV field, so other archives can take our records without guessing.

Each collection, session, recording and file has a persistent identifier, an [Archival Resource Key](https://en.wikipedia.org/wiki/Archival_Resource_Key) (ARK) under the [Name Assigning Authority Number](https://en.wikipedia.org/wiki/Archival_Resource_Key#Structure) (NAAN), a unique identifier, 15056 (for example ark:15056/osa-juy001 for a Juray recording). The whole archive is versioned on Zenodo under DOI [10.5281/zenodo.24684619](https://doi.org/10.5281/zenodo.24684619). We deposit the recordings to other collaborating archives. For instance, the [Kusunda](https://lac.uni-koeln.de/collections/11341/0000-0000-0000-A231/) and [Lanjia Sora](https://lac.uni-koeln.de/collections/11341/0000-0000-0000-439E/) collections are at the Language Archive Cologne, Juray at the [Endangered Languages Archive](https://hdl.handle.net/2196/c6ab6125-379b-46b2-b756-ee5e1b0d744e) (ELAR), and new recordings on the Internet Archive. The interface is in English and Odia, and anyone can translate it from one string file. We plan to use [Translatewiki.net](https://translatewiki.net/) in the future for localisation.

We now add a reviewed and complete recording in this order: OpenSpeaks Archives first, then the Internet Archives, and then to Wikimedia Commons. A Tome record upload to OpenSpeaks Archives follows an immediate upload of the media to the Internet Archive (MOV or MP4 for video and WAVE for audio). Wikimedia Commons and Wikidata (using QuickStatement) records are uploaded through Tome.

OpenSpeaks Archives will undergo many more improvements in the coming weeks and months. The second post of this series will cover our tools, a user interview and how we identified several issues/needs for improvements and how we made those changes, and what's next.
