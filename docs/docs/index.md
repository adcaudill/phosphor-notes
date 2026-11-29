---
title: Documentation
layout: page
permalink: /docs/
description: Guides for using Phosphor Notes, and technical notes on how it works under the hood.
---

{%- assign all_docs = site.pages | where_exp: "p", "p.path contains 'docs/'" | where_exp: "p", "p.name != 'index.md'" | sort: "title" -%}

## Guides

<div class="doc-cards">
{%- for d in all_docs -%}
{%- assign parts = d.path | split: '/' -%}
{%- if parts.size == 2 %}
  <a class="doc-card" href="{{ d.url | relative_url }}"><strong>{{ d.title }}</strong><span>{{ d.description }}</span></a>
{%- endif -%}
{%- endfor %}
</div>

## Technical notes

For developers, security researchers and the curious: how Phosphor works on the inside.

<div class="doc-cards">
{%- for d in all_docs -%}
{%- assign parts = d.path | split: '/' -%}
{%- if parts.size > 2 and parts[1] == 'technical_notes' %}
  <a class="doc-card" href="{{ d.url | relative_url }}"><strong>{{ d.title }}</strong><span>{{ d.description }}</span></a>
{%- endif -%}
{%- endfor %}
</div>

## Need help?

Found a bug or have a question? [Open an issue on GitHub]({{ site.github_url }}/issues). The source is all there too, if you'd like to see how something works.
