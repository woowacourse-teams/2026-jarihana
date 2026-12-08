-- Card metadata follows the theme when its default blueprint version changes.
ALTER TABLE space_blueprint_default
    ADD COLUMN display_name TEXT,
    ADD COLUMN description TEXT,
    ADD COLUMN facility TEXT,
    ADD COLUMN image_url TEXT,
    ADD COLUMN display_order INTEGER;

UPDATE space_blueprint_default AS blueprint
SET display_name = card->>'name',
    description = card->>'description',
    facility = card->>'facility',
    image_url = card->>'imageUrl',
    display_order = ordinal
FROM jsonb_array_elements($theme_cards$
[
  {"id": "lounge", "name": "기본 아지트", "description": "함께 쉬고 이야기하는 우리 동아리방", "facility": "공동 테이블 · 작은 카페 · 2층 라운지", "imageUrl": "/clubhouse-themes/lounge.webp"},
  {"id": "climbing", "name": "클라이밍", "description": "12m 높이의 홀과 암벽과 중층 라운지가 있는 우리 암장", "facility": "대형 암벽 · 장비 보관 · 중층 관람 라운지", "imageUrl": "/clubhouse-themes/climbing.webp"},
  {"id": "boardgame", "name": "보드게임", "description": "게임 라이브러리와 복층 라운지에서 함께 노는 공간", "facility": "보드게임 서가 · 넓은 게임 테이블 · 중층 라운지", "imageUrl": "/clubhouse-themes/boardgame.webp"},
  {"id": "dining", "name": "맛집 · 다이닝", "description": "오픈 키친과 긴 식탁, 복층 카페에서 함께 먹는 아지트", "facility": "주방 · 공동 식탁 · 중층 다이닝", "imageUrl": "/clubhouse-themes/dining.webp"},
  {"id": "band", "name": "밴드", "description": "함께 연주하고 머무는 우리 연습실", "facility": "합주 무대 · 믹싱 데스크 · 중층 라운지", "imageUrl": "/clubhouse-themes/band.webp"},
  {"id": "study", "name": "개발 · 스터디", "description": "함께 만들고 배우는 밝은 복층 작업실", "facility": "협업 데스크 · 발표 보드 · 개인 작업석", "imageUrl": "/clubhouse-themes/study.webp"},
  {"id": "photo", "name": "사진", "description": "촬영하고 전시하고, 함께 사진을 고르는 스튜디오", "facility": "촬영 배경 · 카메라 보관 · 편집과 전시", "imageUrl": "/clubhouse-themes/photo.webp"},
  {"id": "startrack", "name": "스타트렉", "description": "우아한테크코스 8기 판교 캠퍼스의 열린 발표 광장", "facility": "대형 스크린 · 가로로 긴 3단 벤치", "imageUrl": "/clubhouse-themes/startrack.webp"}
]
$theme_cards$::jsonb) WITH ORDINALITY AS seed(card, ordinal)
WHERE blueprint.template_key = card->>'id';
