# Joue le rôle du serveur loué : un Ubuntu neuf, avec son compte « ubuntu », un mot de passe accepté comme chez l'hébergeur, et
# une clé de maintenance. Les vrais scripts le préparent ensuite.
FROM ubuntu:26.04
RUN apt-get -qq update && DEBIAN_FRONTEND=noninteractive apt-get -qq -y install --no-install-recommends \
      systemd systemd-sysv dbus openssh-server sudo iproute2 iptables kmod procps ca-certificates > /dev/null \
    && rm -rf /var/lib/apt/lists/* \
    && systemctl enable ssh > /dev/null 2>&1
# Mot de passe inventé. betterleaks:allow
RUN echo "ubuntu:essai-refuse" | chpasswd \
    && echo "ubuntu ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/90-cloud-init-users \
    && echo "PasswordAuthentication yes" > /etc/ssh/sshd_config.d/50-cloud-init.conf
STOPSIGNAL SIGRTMIN+3
CMD ["/sbin/init"]
