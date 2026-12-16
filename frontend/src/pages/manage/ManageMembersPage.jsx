import { useEffect, useState } from "react";
import { ChevronDown, EllipsisVertical, Search, UsersRound } from "lucide-react";
import { useParams } from "react-router";
import { useInfiniteGroupMembers, useTransferLeader } from "../../features/member/index.js";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Avatar,
  IconButton,
  Skeleton,
  StatusBadge,
  useToast
} from "../../shared/ui/index.js";
import {
  courseLabel,
  errorView,
  flattenPages,
  formatDate,
  generationLabel,
  memberTypeLabel,
  nonCrewMemberTypeLabel,
  roleLabel,
  statusTone
} from "./manageUtils.js";
import { ManagementContext, ManagementPageHeading } from "./ManagementContext.jsx";
import "./manage.css";

function joinedAtTimestamp(value) {
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

export function ManageMembersPage() {
  const { groupId } = useParams();
  const membersQuery = useInfiniteGroupMembers(groupId);
  const transferLeader = useTransferLeader(groupId);
  const toast = useToast();
  const [candidate, setCandidate] = useState(null);
  const [mutationError, setMutationError] = useState(null);
  const [search, setSearch] = useState("");
  const [course, setCourse] = useState("");
  const [sort, setSort] = useState("RECENT");
  const [openMenuMemberId, setOpenMenuMemberId] = useState(null);
  const members = flattenPages(membersQuery.data);
  const normalizedSearch = search.trim().toLocaleLowerCase("ko-KR");
  const visibleMembers = members.filter((member) => {
    const matchesCourse = !course || (nonCrewMemberTypeLabel(course) ? member.memberType === course : member.course === course);
    const searchable = `${member.crewName} ${generationLabel(member.generation)} ${memberTypeLabel(member.memberType)} ${courseLabel(member.course) ?? ""}`;
    return matchesCourse && searchable.toLocaleLowerCase("ko-KR").includes(normalizedSearch);
  });
  const sortedMembers = [...visibleMembers].sort((first, second) => {
    if (sort === "NICKNAME") {
      return first.crewName.localeCompare(second.crewName, "ko-KR");
    }

    return joinedAtTimestamp(second.joinedAt) - joinedAtTimestamp(first.joinedAt);
  });

  useEffect(() => {
    if (openMenuMemberId === null) return undefined;

    function closeOnOutsideClick(event) {
      if (!event.target.closest?.(".manage-member-menu")) setOpenMenuMemberId(null);
    }

    function closeOnEscape(event) {
      if (event.key === "Escape") setOpenMenuMemberId(null);
    }

    document.addEventListener("click", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("click", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [openMenuMemberId]);

  function handleMemberAction(member, action) {
    setOpenMenuMemberId(null);
    if (action === "TRANSFER") setCandidate(member);
    if (action === "REMOVE") toast.show({ title: "아직 지원되지 않는 기능입니다." });
  }

  async function confirmTransfer() {
    if (!candidate) return;
    setMutationError(null);
    try {
      await transferLeader.mutateAsync({ groupMemberId: candidate.groupMemberId });
      setCandidate(null);
    } catch (error) {
      setMutationError(error);
      throw error;
    }
  }

  if (membersQuery.isPending) {
    return <ManageLoading title="참여자 관리" />;
  }

  if (membersQuery.isError) {
    const view = errorView(membersQuery.error);
    return (
      <div className="manage-page">
        <ErrorState
          action={<Button onClick={() => membersQuery.refetch()}>다시 시도</Button>}
          description={view.description}
          title={view.title}
        />
      </div>
    );
  }

  return (
    <div className="manage-page">
      <ManagementContext active="members" groupId={groupId} />
      <ManagementPageHeading
        description="승인된 크루와 역할, 가입일을 확인하고 참여자를 관리해요."
        statIcon={<UsersRound aria-hidden="true" size={20} />}
        statValue={`${members.length}명`}
        title="참여자 관리"
      />

      {mutationError ? <InlineError error={mutationError} /> : null}
      <div className="manage-member-controls manage-member-controls--figma">
        <label className="manage-member-search">
          <span className="manage-visually-hidden">참여자 검색</span>
          <Search aria-hidden="true" className="manage-member-search__icon" size={20} />
          <input
            aria-label="참여자 검색"
            className="ui-field__control--underline"
            data-ph-capture-attribute-action="manage_member_search"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="닉네임, 과정, 기수 검색"
            type="search"
            value={search}
          />
        </label>
        <div aria-label="과정 및 회원 유형 필터" className="manage-course-filters" role="group">
          {[
            ["", "전체"],
            ["BACKEND", "백엔드"],
            ["FRONTEND", "프론트엔드"],
            ["ANDROID", "안드로이드"],
            ["COACH", "코치"],
            ["BOOTCAMP", "부트캠프"],
            ["PROFESSIONAL", "현직자"],
            ["MEMBER", "멤버"]
          ].map(([value, label]) => (
            <button
              aria-pressed={course === value}
              key={value || "all"}
              onClick={() => setCourse(value)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
        <label className="manage-member-sort">
          <span className="manage-visually-hidden">정렬 기준</span>
          <select aria-label="정렬 기준" onChange={(event) => setSort(event.target.value)} value={sort}>
            <option value="RECENT">최근 가입순</option>
            <option value="NICKNAME">닉네임 순</option>
          </select>
          <ChevronDown aria-hidden="true" className="manage-member-sort__icon" size={18} />
        </label>
      </div>

      {members.length === 0 ? (
        <EmptyState title="아직 함께하는 참여자가 없어요" />
      ) : sortedMembers.length === 0 ? (
        <EmptyState title="검색 조건에 맞는 참여자가 없어요" />
      ) : (
        <section className="manage-table-panel" aria-labelledby="member-table-title">
          <h3 className="manage-visually-hidden" id="member-table-title">
            모임 참여자
          </h3>
          <table aria-label="모임 참여자" className="manage-member-table">
            <colgroup>
              <col className="manage-member-table__col--crew" />
              <col className="manage-member-table__col--course" />
              <col className="manage-member-table__col--generation" />
              <col className="manage-member-table__col--role" />
              <col className="manage-member-table__col--joined" />
              <col className="manage-member-table__col--actions" />
            </colgroup>
            <thead>
              <tr>
                <th>크루</th>
                <th>과정</th>
                <th>기수</th>
                <th>역할</th>
                <th>가입일</th>
                <th aria-label="관리 메뉴" />
              </tr>
            </thead>
            <tbody>
              {sortedMembers.map((member) => (
                <tr aria-label={`${member.crewName} 참여자`} key={member.groupMemberId}>
                  <td data-label="크루">
                    <div className="manage-member-identity">
                      <Avatar
                        alt={`${member.crewName} 프로필`}
                        className="manage-avatar"
                        fallback={member.crewName.slice(0, 1)}
                        size="sm"
                        src={member.avatarUrl}
                      />
                      <strong>{member.crewName}</strong>
                    </div>
                  </td>
                  <td data-label="과정">
                    {nonCrewMemberTypeLabel(member.memberType) ?? courseLabel(member.course)}
                  </td>
                  <td data-label="기수">
                    {nonCrewMemberTypeLabel(member.memberType) ? "-" : generationLabel(member.generation)}
                  </td>
                  <td data-label="역할">
                    <StatusBadge tone={statusTone(member.role)}>
                      {roleLabel(member.role)}
                    </StatusBadge>
                  </td>
                  <td data-label="가입일">{formatDate(member.joinedAt)}</td>
                  <td>
                    {member.role !== "LEADER" ? (
                      <div className="manage-member-actions">
                        <div className="manage-member-menu">
                          <IconButton
                            aria-expanded={openMenuMemberId === member.groupMemberId}
                            aria-haspopup="menu"
                            className="manage-member-menu__trigger"
                            label={`${member.crewName} 관리 메뉴`}
                            onClick={() =>
                              setOpenMenuMemberId((current) =>
                                current === member.groupMemberId ? null : member.groupMemberId
                              )
                            }
                            variant="tertiary"
                          >
                            <EllipsisVertical aria-hidden="true" size={20} />
                          </IconButton>
                          {openMenuMemberId === member.groupMemberId ? (
                            <div className="manage-member-menu__popover" role="menu">
                              <button
                                className="manage-member-menu__item"
                                onClick={() => handleMemberAction(member, "TRANSFER")}
                                role="menuitem"
                                type="button"
                              >
                                모임장 넘기기
                              </button>
                              <button
                                className="manage-member-menu__item manage-member-menu__item--danger"
                                onClick={() => handleMemberAction(member, "REMOVE")}
                                role="menuitem"
                                type="button"
                              >
                                내보내기
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {membersQuery.hasNextPage ? (
            <div className="manage-pagination">
              <Button
                onClick={() => membersQuery.fetchNextPage()}
                pending={membersQuery.isFetchingNextPage}
                variant="secondary"
              >
                참여자 더 보기
              </Button>
            </div>
          ) : null}
        </section>
      )}

      <ConfirmDialog
        closeAction="leader_transfer_confirm_dismiss"
        cancelAction="leader_transfer_cancel"
        confirmAction="leader_transfer_confirm"
        cancelLabel="취소"
        confirmLabel="모임장 넘기기"
        description={
          candidate
            ? `모임장 권한이 ${candidate.crewName}님에게 이전되고, 현재 모임장 권한은 해제돼요. 이 작업은 즉시 반영돼요.`
            : ""
        }
        onClose={() => setCandidate(null)}
        onConfirm={confirmTransfer}
        open={Boolean(candidate)}
        pending={transferLeader.isPending}
        title="모임장을 넘길까요?"
      />
    </div>
  );
}

function ManageLoading({ title }) {
  return (
    <div aria-busy="true" className="manage-page">
      <h1>{title}</h1>
      <Skeleton count={4} />
    </div>
  );
}

function InlineError({ error }) {
  const view = errorView(error);
  return (
    <div className="manage-inline-error" role="alert">
      <strong>{view.title}</strong>
      <span>{view.description}</span>
    </div>
  );
}
