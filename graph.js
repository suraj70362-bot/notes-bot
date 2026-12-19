(function (global) {
  'use strict';

  function extractWikiLinksLocal(text) {
    if (!text) return [];
    var matches = String(text).match(/\[\[([^[\]\n]+?)\]\]/g) || [];
    var seen = {};
    var out = [];
    for (var i = 0; i < matches.length; i++) {
      var target = matches[i].slice(2, -2).trim();
      var key = target.toLowerCase();
      if (target && !seen[key]) {
        seen[key] = true;
        out.push(target);
      }
    }
    return out;
  }

  function buildGraphData(notes, tagFilter) {
    var list = Array.isArray(notes) ? notes : [];
    var filtered = tagFilter && tagFilter !== 'all'
      ? list.filter(function (n) {
          return Array.isArray(n.tags) && n.tags.some(function (t) {
            return String(t).toLowerCase() === String(tagFilter).toLowerCase();
          });
        })
      : list.slice();

    var titleMap = {};
    var nodes = [];
    for (var i = 0; i < filtered.length; i++) {
      var n = filtered[i];
      if (n.title) {
        titleMap[String(n.title).trim().toLowerCase()] = n.id;
      }
      nodes.push({
        id: n.id,
        title: n.title || 'Untitled',
        category: n.category || 'General',
        color: n.color || 'none',
        tags: Array.isArray(n.tags) ? n.tags.slice() : [],
        pinned: Boolean(n.pinned),
        studyStatus: n.studyStatus || 'to-study',
        degree: 0,
        x: 0,
        y: 0
      });
    }

    var edges = [];
    var edgeSeen = {};
    var nodeIdxById = {};
    for (var j = 0; j < nodes.length; j++) {
      nodeIdxById[nodes[j].id] = j;
    }

    function addEdge(srcId, dstId, type, label) {
      if (!srcId || !dstId || srcId === dstId) return;
      var pair = srcId < dstId ? srcId + '|' + dstId + '|' + type : dstId + '|' + srcId + '|' + type;
      if (edgeSeen[pair]) return;
      edgeSeen[pair] = true;
      edges.push({ source: srcId, target: dstId, type: type, label: label || '' });
      if (nodeIdxById[srcId] !== undefined) nodes[nodeIdxById[srcId]].degree += 1;
      if (nodeIdxById[dstId] !== undefined) nodes[nodeIdxById[dstId]].degree += 1;
    }

    // 1. [[Wiki-Link]] edges
    for (var a = 0; a < filtered.length; a++) {
      var src = filtered[a];
      var links = extractWikiLinksLocal(src.body);
      for (var l = 0; l < links.length; l++) {
        var targetId = titleMap[links[l].toLowerCase()];
        if (targetId) {
          addEdge(src.id, targetId, 'wikilink', '[[' + links[l] + ']]');
        }
      }
    }

    // 2. Shared #tag edges
    for (var x = 0; x < filtered.length; x++) {
      var tagsX = Array.isArray(filtered[x].tags) ? filtered[x].tags : [];
      if (!tagsX.length) continue;
      for (var y = x + 1; y < filtered.length; y++) {
        var tagsY = Array.isArray(filtered[y].tags) ? filtered[y].tags : [];
        for (var tx = 0; tx < tagsX.length; tx++) {
          var tag = String(tagsX[tx]).toLowerCase();
          if (tag === 'example') continue;
          if (tagsY.some(function (ty) { return String(ty).toLowerCase() === tag; })) {
            addEdge(filtered[x].id, filtered[y].id, 'tag', '#' + tag);
            break;
          }
        }
      }
    }

    return { nodes: nodes, edges: edges };
  }

  function computeGraphLayout(notes, tagFilter, width, height) {
    var w = Math.max(width || 340, 260);
    var h = Math.max(height || 360, 260);
    var graph = buildGraphData(notes, tagFilter);
    var nodes = graph.nodes;
    var edges = graph.edges;
    var count = nodes.length;
    if (!count) return { nodes: [], edges: [], width: w, height: h };

    var cx = w / 2;
    var cy = h / 2;
    var radius = Math.min(w, h) * 0.34;

    if (count === 1) {
      nodes[0].x = cx;
      nodes[0].y = cy;
      return { nodes: nodes, edges: edges, width: w, height: h };
    }

    for (var i = 0; i < count; i++) {
      var angle = (2 * Math.PI * i) / count - Math.PI / 2;
      nodes[i].x = cx + radius * Math.cos(angle);
      nodes[i].y = cy + radius * Math.sin(angle);
    }

    // Light deterministic force relaxation so linked nodes group gently without overlapping
    var byId = {};
    for (var m = 0; m < count; m++) byId[nodes[m].id] = nodes[m];

    var iterations = Math.min(55, 18 + count * 3);
    for (var iter = 0; iter < iterations; iter++) {
      var dispX = new Array(count).fill(0);
      var dispY = new Array(count).fill(0);

      for (var p = 0; p < count; p++) {
        for (var q = p + 1; q < count; q++) {
          var dx = nodes[p].x - nodes[q].x;
          var dy = nodes[p].y - nodes[q].y;
          var dist = Math.sqrt(dx * dx + dy * dy) || 1;
          var minDist = 82;
          if (dist < minDist) {
            var push = ((minDist - dist) / dist) * 0.35;
            dispX[p] += dx * push;
            dispY[p] += dy * push;
            dispX[q] -= dx * push;
            dispY[q] -= dy * push;
          }
        }
      }

      for (var e = 0; e < edges.length; e++) {
        var u = byId[edges[e].source];
        var v = byId[edges[e].target];
        if (!u || !v) continue;
        var edx = v.x - u.x;
        var edy = v.y - u.y;
        var edist = Math.sqrt(edx * edx + edy * edy) || 1;
        var ideal = edges[e].type === 'wikilink' ? 96 : 124;
        var pull = ((edist - ideal) / edist) * 0.08;
        u.x += edx * pull;
        u.y += edy * pull;
        v.x -= edx * pull;
        v.y -= edy * pull;
      }

      for (var k = 0; k < count; k++) {
        nodes[k].x += dispX[k] + (cx - nodes[k].x) * 0.025;
        nodes[k].y += dispY[k] + (cy - nodes[k].y) * 0.025;
        var pad = 42;
        nodes[k].x = Math.max(pad, Math.min(w - pad, nodes[k].x));
        nodes[k].y = Math.max(pad, Math.min(h - pad, nodes[k].y));
      }
    }

    return { nodes: nodes, edges: edges, width: w, height: h };
  }

  function findNodeAtPoint(nodes, worldX, worldY, hitRadius) {
    var r = hitRadius || 24;
    for (var i = nodes.length - 1; i >= 0; i--) {
      var n = nodes[i];
      var dx = worldX - n.x;
      var dy = worldY - n.y;
      if (dx * dx + dy * dy <= r * r) {
        return n;
      }
    }
    return null;
  }

  function drawGraphCanvas(ctx, graphState, options) {
    if (!ctx || !graphState) return;
    var opts = options || {};
    var width = opts.width || graphState.width || 360;
    var height = opts.height || graphState.height || 380;
    var isDark = opts.theme === 'dark';
    var panX = opts.panX || 0;
    var panY = opts.panY || 0;
    var selectedId = opts.selectedNodeId || null;

    ctx.clearRect(0, 0, width, height);

    var palette = isDark
      ? {
          text: '#e6e8ec',
          muted: '#9aa3b2',
          wikiEdge: 'rgba(139, 152, 240, 0.72)',
          tagEdge: 'rgba(154, 163, 178, 0.28)',
          nodeStroke: '#14171f',
          selectedHalo: 'rgba(139, 152, 240, 0.35)',
          colors: {
            none: '#5c6bc0',
            indigo: '#7986cb',
            sage: '#4db6ac',
            amber: '#ffb74d',
            rose: '#e57373',
            sky: '#4fc3f7',
            violet: '#ba68c8'
          }
        }
      : {
          text: '#24292f',
          muted: '#57606a',
          wikiEdge: 'rgba(76, 95, 213, 0.65)',
          tagEdge: 'rgba(87, 96, 106, 0.26)',
          nodeStroke: '#fafaf7',
          selectedHalo: 'rgba(76, 95, 213, 0.22)',
          colors: {
            none: '#4c5fd5',
            indigo: '#4c5fd5',
            sage: '#2f855a',
            amber: '#c07a1c',
            rose: '#c0566b',
            sky: '#2b7cb3',
            violet: '#7b55b8'
          }
        };

    var byId = {};
    for (var i = 0; i < graphState.nodes.length; i++) {
      byId[graphState.nodes[i].id] = graphState.nodes[i];
    }

    ctx.save();
    ctx.translate(panX, panY);

    // Draw edges
    for (var e = 0; e < graphState.edges.length; e++) {
      var edge = graphState.edges[e];
      var src = byId[edge.source];
      var dst = byId[edge.target];
      if (!src || !dst) continue;

      ctx.beginPath();
      if (edge.type === 'tag') {
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = palette.tagEdge;
        ctx.lineWidth = 1.3;
      } else {
        ctx.setLineDash([]);
        ctx.strokeStyle = palette.wikiEdge;
        ctx.lineWidth = 2.1;
      }
      ctx.moveTo(src.x, src.y);
      ctx.lineTo(dst.x, dst.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Draw nodes and crisp labels
    ctx.font = '600 11.5px system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Devanagari", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    for (var nIdx = 0; nIdx < graphState.nodes.length; nIdx++) {
      var node = graphState.nodes[nIdx];
      var r = Math.min(20, 12 + node.degree * 1.5);
      var fill = palette.colors[node.color] || palette.colors.none;

      if (node.id === selectedId) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, r + 7, 0, Math.PI * 2);
        ctx.fillStyle = palette.selectedHalo;
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = palette.nodeStroke;
      ctx.stroke();

      var label = node.title.length > 20 ? node.title.slice(0, 18) + '…' : node.title;
      ctx.fillStyle = palette.text;
      ctx.fillText(label, node.x, node.y + r + 5);
    }

    ctx.restore();
  }

  var api = {
    buildGraphData: buildGraphData,
    computeGraphLayout: computeGraphLayout,
    findNodeAtPoint: findNodeAtPoint,
    drawGraphCanvas: drawGraphCanvas
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.NotesBotGraph = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
