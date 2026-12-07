import { z } from "zod";

import { appearanceSchema } from "../avatar/api.js";

const CREW_NAME_PATTERN = /^[가-힣]{2,4}$/;
const CREW_NAME_MESSAGE = "닉네임은 한글 2~4자로 입력해 주세요.";

/**
 * 가입 화면에서 입력하는 닉네임을 검사한다. 기수와 과정은 서버가 크루 명단으로 정한다.
 */
export const memberSignupFormSchema = z.object({
  crewName: z.string().trim().regex(CREW_NAME_PATTERN, CREW_NAME_MESSAGE)
});

/** 가입 API로 보내는 요청 본문이다. */
export const memberSignupRequestSchema = z
  .object({
    crewName: z.string().regex(CREW_NAME_PATTERN, CREW_NAME_MESSAGE),
    appearance: appearanceSchema.optional()
  })
  .strict();
