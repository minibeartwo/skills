# CD 项目约定

本页只用于克罗恩病项目。Skill 保存在本机。项目代码、环境、日志、临时文件及结果均留在 CD 目录中。以用户确认的最新设计和实际文件为准。

## 路径和环境

| 用途 | 路径 |
| --- | --- |
| Windows 映射目录 | `Z:\nas_2\WeiZiBao\CD` |
| 服务器项目目录 | `/nas_2/WeiZiBao/CD` |
| 服务器解释器 | `/nas_2/WeiZiBao/CD/environment/bin/python` |
| 原项目，只读 | `/server03_data/YuSuhong/Master_Graduate_Project/` |
| 输入和权重配置 | `code/common/config.yaml` |

项目根目录保留 `readme.md`、`environment/` 和 `code/`。当前虚拟环境复用原环境的部分依赖，运行前检查解释器和依赖。优先使用 CPU。运行命令从服务器的 CD 目录执行。将 `TMPDIR`、`MPLCONFIGDIR` 指向方法的工作目录或其临时子目录，用 `-B` 避免在原项目写入字节码。

## 方法与任务

按 `readme.md` 第 04 节确定分析顺序，第 06 节核对已确认的实验设计。编号对应方法大类。目录存在仅表示已规划，先核对实际入口。

| 方法目录 | 实施约定 |
| --- | --- |
| `01_counterfactual/` | 反事实分析用 `analysis`，结果一致性分析用 `consistency`。两项任务分别运行和保存。 |
| `02_shap/` | 参考病例从对应折训练集选取。记录模型输出尺度和背景样本选择方式。 |
| `03_heatmap/` | CT 与病理分开处理，保留切片或图块的对应关系。 |
| `04_causal_structure/` | 记录输入变量、算法和假设。探索得到的关系不能直接解释为因果。 |
| `05_firth/` | 需要另建回归模型。单独记录变量选择、编码和拟合结果。 |

### 公共模块

- `dataset.py` 提供 `load_config()`、`load_folds(config)` 和 `read_bag(...)`，按编号对齐临床、CT 和病理数据。
- `model.py` 提供 `load_concat(config, fold)` 和 `load_tabnet(config, fold)`。复用 `predict.py` 的 `predict(...)` 及 `verify.py` 的 `reference_predictions(...)`、`verify_baseline(...)` 核对原概率。
- `console.py` 提供 `run_log(method, task)` 和 `progress(items, description, unit, total=...)`。参考 `code/01_counterfactual/src/run.py` 的调用方式。保留 `common/archive/` 中的历史文件。

## 数据和结果核对

① 当前目标是预测第 14 周治疗应答，正类为 1，对应 `prob_1`。主模型为 Concat，临床对照为 TabNet。保留原始 `seed_1108` 五折名单。

② 104 例折外预测只使用各自的验证折模型。26 例留出集逐折计算，再按患者合并五折概率。两组分开报告。已处理临床表按该折 `preprocess.json` 的列顺序读取，避免重复缩放。当前原预测复现的最大绝对误差阈值为 `0.00001`。

③ 反事实分析逐一改变全部 13 个临床变量，其他输入保持不变。连续变量取本折训练集第 25 和第 75 百分位，性别比较 0 和 1。两模型共用同一对取值。取值和逐折明细见 `work/analysis/values.csv`、`fold_detail.csv`。

④ `results/analysis/individual.csv` 保存原预测、两种取值下的概率及其差。用 `prob_high - prob_low` 算 `delta_prob`，乘 100 得到 `delta_pp`。留出集的折号和高低值按折顺序以 `|` 分隔。`summary.csv` 按平均绝对变化排名，另保留有方向的平均变化。模型敏感性排名不能直接当作发病风险或治疗因果效应。

⑤ 需要分组时使用 `--subgroup`。当前做法用 Concat 原始折外概率的中位数分组，两模型和留出集沿用该阈值。`subgroup.csv` 按组统计人数和平均变化。当前完整分析应有 3,380 条个人明细、52 条指标汇总，开启分组时另有 104 条分组结果。数据、模型或分组变动时重新推算数量。

⑥ 一致性分析读取 `results/analysis/individual.csv`，按 `split + patient_id + variable` 一一配对两个模型，再核对 `fold`、`value_low` 和 `value_high`。单独输出到 `work/consistency/` 和 `results/consistency/`。沿用已确认的方向判定与排名规则，说明零差值和并列排名的处理方式。

## 反事实分析验证命令

```bash
cd /nas_2/WeiZiBao/CD
environment/bin/python -Bsu code/01_counterfactual/src/run.py --check --subgroup
```

该命令会执行全量验证，只保留日志。用户要求正式运行时去掉 `--check`，按需保留 `--subgroup`。日志位于 `code/01_counterfactual/logs/`，文件名以 `_analysis_check.log` 或 `_analysis.log` 结尾。
