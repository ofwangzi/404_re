export function linesFor(id, s) {
  const a = s.neilVariant === "A",
    seen = (key) => s.seen.includes(key);
  if (id === "niel") {
    if (s.clearedStages.includes("1-3") && !seen("niel:boss"))
      return {
        key: "niel:boss",
        lines: a
          ? [
              "尽头那东西守着钥匙。它没做完，所以不讲道理。",
              "准备好了再来找我。",
            ]
          : ["钥匙在我这儿。", "想拿，就从我这里过去。"],
      };
    if (s.clearedStages.includes("1-1") && !seen("niel:return"))
      return {
        key: "niel:return",
        lines: [
          a
            ? "还活着，不错。去老张那儿看看，他摊上的东西能让你活得更久。"
            : "比我想的慢。老张那边开张了，别空着手往前走。",
        ],
      };
    if (!seen("niel:first"))
      return {
        key: "niel:first",
        lines: a
          ? [
              "又来一个？",
              "别找门了，那框是空的。想出去，就一关一关往前打。",
              "我带你走第一段。跟紧，这里的怪还没调好，下手没轻重。",
              "走吧。",
            ]
          : [
              "新来的测试玩家。",
              "门没了，出口在最后一关。前提是你过得了我这里。",
              "先去把这一章打一遍。打完，我在尽头等你。",
              "别在半路倒下，我懒得去捡。",
            ],
      };
    return {
      lines: [
        s.clearedStages.length
          ? a
            ? "再走一遍？行。"
            : "还不够？那就再打一遍。"
          : a
            ? "走吧。"
            : "别在半路倒下，我懒得去捡。",
      ],
    };
  }
  const data = {
    zhang: {
      locked: ["还没开张。先去打一关，带点料回来，咱再谈生意。"],
      first: [
        "来了来了！料带回来了？",
        "武器这东西，合一把是一把。钱不够？好说，先欠着，利息嘛……下次再说。",
      ],
      again: ["老规矩，看好了再买，出了门概不退换。"],
    },
    zwhy: {
      locked: ["别急着找我，你现在这手速，进我那关就是送。"],
      first: [
        "行，有点意思了。",
        "我这儿有一段没人打得完的路，限时的。你要是破了纪录，我认你。",
        "对了，打过的关能回去再打。Boss 掉的那些词条，每次都不一样。",
      ],
      again: ["来，冲纪录。"],
    },
    kezi: {
      locked: ["现在不是办理时间。前面三段走完，再来窗口。"],
      first: [
        "手续齐了。",
        "我负责这片的巡查。有几段路，规划图上没有，算违建。你替我跑一趟，看看都通到哪儿。",
      ],
      again: [
        s.clearedStages.includes("1-S2")
          ? "上次漏了一条，再跑一趟。"
          : "上了锁的地方先登记，别硬撬。等你手续齐了再来。",
      ],
    },
  }[id];
  const key = `${id}:open`;
  return !s.npcOpen[id]
    ? { lines: data.locked }
    : !seen(key)
      ? { key, lines: data.first }
      : { lines: data.again };
}
export function endingLines(s) {
  return [
    "场景「第一章」：完成度 100%。",
    ...(s.neilVariant === "A"
      ? ["信仰尼尔：钥匙收好。下一章，我就不陪了。"]
      : [
          "信仰尼尔：……行，你过去了。",
          "下一章我跟你走一段。别误会，我只是也想看看出口长什么样。",
        ]),
    "老张：哎，这屋终于有颜色了。",
    "zwhy：下一章见，记得回来破我纪录。",
    "稞子哥：门那边有动静。我去登记一下。",
  ];
}
