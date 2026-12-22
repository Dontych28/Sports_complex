# ER-диаграмма «Спорткомплекс»

Схема PostgreSQL из [001_schema.sql](../db/migrations/001_schema.sql) содержит 10 таблиц, 36 полей и 10 внешних ключей.

[Исходник для draw.io](er-diagram.drawio) · [SVG для отчёта](er-diagram.svg) · [PNG высокого разрешения](er-diagram.png)

![ER-диаграмма базы данных «Спорткомплекс»](er-diagram.svg)

## Как читать схему

- **PK** — первичный ключ, **FK** — внешний ключ, **UQ** (в Mermaid **UK**) — уникальность. Метка **NULL** стоит только у двух необязательных полей — `users.password_hash` и `orders.legacy_number`.
- Две черты обозначают ровно одного родителя. Кружок с тремя расходящимися линиями обозначает от нуля до многих дочерних записей (`0..*`).
- В `cart_items` поля `user_id` и `session_id` вместе образуют первичный ключ. В `order_items` его образуют `order_id` и `session_id`. Каждое из этих четырёх полей также служит внешним ключом. Так реализованы связи «многие ко многим» между пользователями и занятиями и между заявками и занятиями.
- В `sessions` уникальны две пары — `(hall_id, starts_at)` и `(trainer_id, starts_at)`. В одно и то же время не могут начинаться два занятия в одном зале или у одного тренера.

## Исходник Mermaid

`price` и `unit_price` имеют тип `numeric(10,2)`. Точность и масштаб указаны в комментариях к полям.

```mermaid
erDiagram
  roles {
    integer id PK
    text code UK
  }
  users {
    integer id PK
    integer role_id FK
    text full_name
    text email UK
    text password_hash "NULL"
  }
  categories {
    integer id PK
    text name UK
  }
  sections {
    integer id PK
    integer category_id FK
    text name UK
    text description
  }
  trainers {
    integer id PK
    text full_name
  }
  halls {
    integer id PK
    text name UK
  }
  sessions {
    integer id PK
    integer section_id FK
    integer trainer_id FK "UK с starts_at"
    integer hall_id FK "UK с starts_at"
    timestamptz starts_at
    integer capacity
    numeric price "numeric(10,2)"
    boolean is_active
  }
  cart_items {
    integer user_id PK, FK
    integer session_id PK, FK
    timestamptz added_at
  }
  orders {
    integer id PK
    integer user_id FK
    text legacy_number UK "NULL"
    text status
    timestamptz created_at
  }
  order_items {
    integer order_id PK, FK
    integer session_id PK, FK
    numeric unit_price "numeric(10,2)"
  }

  roles ||--o{ users : "роль"
  categories ||--o{ sections : "категория"
  sections ||--o{ sessions : "расписание"
  trainers ||--o{ sessions : "ведёт"
  halls ||--o{ sessions : "принимает"
  users ||--o{ cart_items : "корзина"
  sessions ||--o{ cart_items : "выбрано"
  users ||--o{ orders : "оформляет"
  orders ||--o{ order_items : "содержит"
  sessions ||--o{ order_items : "занятие"
```

## Пример из демонстрационных данных

В [исходном CSV](../data/legacy_orders.csv) данные сгруппированы по заявкам. Сведения о бассейне, тренере и занятии повторяются. [Миграция импорта](../db/migrations/002_import_demo.sql) разворачивает список занятий, заполняет справочники и создаёт связи. Одному занятию по плаванию в `sessions` соответствуют две строки `order_items` в разных заявках. Поле `order_items.unit_price` хранит цену на момент оформления, поэтому изменение `sessions.price` не меняет сумму оформленной заявки.
