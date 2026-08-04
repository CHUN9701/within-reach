# Specification Quality Checklist: 信任模型與責任歸屬

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-08-04
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Constitution Compliance

依憲章 Governance：「每一份 spec 必須說明其如何滿足原則 I–III」。

- [x] 原則 I（不宣稱提供無障礙認證）——FR-002、FR-006、FR-007
- [x] 原則 II（AI 估算值絕不當作事實顯示）——FR-001、FR-003
- [x] 原則 III（判定不依賴顏色）——FR-005、SC-004

## Notes

### Q1–Q3 已於 2026-08-04 定案

| # | 決定 |
| --- | --- |
| Q1 | 平台**審核**，通過後才對顧客呈現 |
| Q2 | 平台**就其審核範圍負責**，範圍須明確界定 |
| Q3 | 新增第四態，顯示措辭為**「超出參考範圍」** |

Q4 定為形式查核 + 一致性查核、Q5 定為每項目獨立界線且首階段限縮於通行相關項目。
Q1 於評估後由「全部審核才呈現」改為「未審核者照常呈現並標示」，理由見 spec.md。

### 憲章影響：不需修訂

Q4 排除了「查證是否符合法規」（原選項 C），因此平台不會成為認證者，
憲章原則 I 維持不變。

規格初稿曾寫「Q2 選項 B 會使平台實質成為認證者」，該判斷過於粗略——
「就審核範圍負責」與「宣稱提供認證」不是同一件事，前者範圍有界。
是否牴觸取決於審核範圍，而 Q4 的答案落在安全側。

### 外部前置（不阻擋 plan，但阻擋上線）

| 資料 | 現況 |
| --- | --- |
| 法規門檻值 | `verified_by_legal` 46 筆全為 `FALSE` |
| 第四態界線值 | 未定義 |

兩者皆需法務或無障礙專業顧問，**不得自行編造**，建議合併委外。
資料結構、審核流程、呈現方式、判定邏輯的實作皆不受此阻擋。

### 進入 plan 的條件：已滿足

規格無殘留待釐清項，憲章遵循性已逐條說明。可執行 `/speckit-plan`。

⚠️ plan 階段需注意：第四態的**內部識別名稱不得使用 `not_met`** 或任何帶
「不符合」語意的字。`m/salvage-db-work` 的 `migration_status_not_met.sql`
已使用該名稱，採用前須更名。
